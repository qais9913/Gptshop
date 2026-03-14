from fastapi import FastAPI, APIRouter, HTTPException
from dotenv import load_dotenv
from starlette.middleware.cors import CORSMiddleware
from motor.motor_asyncio import AsyncIOMotorClient
import os
import logging
from pathlib import Path
from pydantic import BaseModel, Field, ConfigDict
from typing import List, Optional
import uuid
from datetime import datetime, timezone
import signal
import sys

# استيراد أنظمة الحماية والنسخ الاحتياطي
from backup_system import backup_system
from protection_system import protection_system


ROOT_DIR = Path(__file__).parent
load_dotenv(ROOT_DIR / '.env')

# MongoDB connection
mongo_url = os.environ['MONGO_URL']
client = AsyncIOMotorClient(mongo_url)
db = client[os.environ['DB_NAME']]

# Create the main app without a prefix
app = FastAPI()

# Create a router with the /api prefix
api_router = APIRouter(prefix="/api")


# Define Models
class StatusCheck(BaseModel):
    model_config = ConfigDict(extra="ignore")  # Ignore MongoDB's _id field
    
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    client_name: str
    timestamp: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))

class StatusCheckCreate(BaseModel):
    client_name: str

class ContentCheckRequest(BaseModel):
    content: str
    source: Optional[str] = "api"

class BackupRequest(BaseModel):
    reason: Optional[str] = "manual"

class ShutdownRequest(BaseModel):
    create_backup: bool = True
    delay_seconds: int = 5

# Add your routes to the router instead of directly to app
@api_router.get("/")
async def root():
    return {"message": "Hello World"}

@api_router.post("/status", response_model=StatusCheck)
async def create_status_check(input: StatusCheckCreate):
    status_dict = input.model_dump()
    status_obj = StatusCheck(**status_dict)
    
    # Convert to dict and serialize datetime to ISO string for MongoDB
    doc = status_obj.model_dump()
    doc['timestamp'] = doc['timestamp'].isoformat()
    
    _ = await db.status_checks.insert_one(doc)
    return status_obj

@api_router.get("/status", response_model=List[StatusCheck])
async def get_status_checks():
    # Exclude MongoDB's _id field from the query results
    status_checks = await db.status_checks.find({}, {"_id": 0}).to_list(1000)
    
    # Convert ISO string timestamps back to datetime objects
    for check in status_checks:
        if isinstance(check['timestamp'], str):
            check['timestamp'] = datetime.fromisoformat(check['timestamp'])
    
    return status_checks

# ====== نظام النسخ الاحتياطي ======

@api_router.post("/backup")
async def create_backup(request: BackupRequest):
    """إنشاء نسخة احتياطية فورية"""
    try:
        result = backup_system.create_backup(reason=request.reason)
        return result
    except Exception as e:
        logger.error(f"خطأ في إنشاء النسخة الاحتياطية: {e}")
        raise HTTPException(status_code=500, detail=str(e))

@api_router.get("/backups")
async def list_backups():
    """قائمة النسخ الاحتياطية المتوفرة"""
    try:
        backups = backup_system.list_backups()
        return {"backups": backups, "count": len(backups)}
    except Exception as e:
        logger.error(f"خطأ في عرض النسخ الاحتياطية: {e}")
        raise HTTPException(status_code=500, detail=str(e))

@api_router.post("/restore/{backup_filename}")
async def restore_backup(backup_filename: str):
    """استعادة نسخة احتياطية"""
    try:
        result = backup_system.restore_backup(backup_filename)
        return result
    except Exception as e:
        logger.error(f"خطأ في استعادة النسخة الاحتياطية: {e}")
        raise HTTPException(status_code=500, detail=str(e))

# ====== نظام الحماية والتحقق من المخالفات ======

@api_router.post("/check-content")
async def check_content(request: ContentCheckRequest):
    """فحص محتوى للتأكد من عدم وجود مخالفات"""
    try:
        result = protection_system.check_content(request.content, source=request.source)
        
        # حفظ المخالفة في MongoDB إذا كانت موجودة
        if result["is_violation"]:
            violation_doc = {
                "id": str(uuid.uuid4()),
                "content": request.content[:200],
                "violation_type": ", ".join([v["type"] for v in result["violations"]]),
                "severity": result["severity"],
                "source": request.source,
                "timestamp": datetime.now(timezone.utc).isoformat(),
                "action_taken": result["action_required"]
            }
            await db.violations.insert_one(violation_doc)
        
        return result
    except Exception as e:
        logger.error(f"خطأ في فحص المحتوى: {e}")
        raise HTTPException(status_code=500, detail=str(e))

@api_router.get("/violations")
async def get_violations(limit: int = 100):
    """الحصول على المخالفات المسجلة"""
    try:
        violations = await db.violations.find({}, {"_id": 0}).sort("timestamp", -1).limit(limit).to_list(limit)
        return {"violations": violations, "count": len(violations)}
    except Exception as e:
        logger.error(f"خطأ في عرض المخالفات: {e}")
        raise HTTPException(status_code=500, detail=str(e))

@api_router.get("/violations/stats")
async def get_violation_stats():
    """إحصائيات المخالفات"""
    try:
        total = await db.violations.count_documents({})
        
        # إحصائيات حسب الخطورة
        severity_counts = {}
        for severity in ["low", "medium", "high", "critical"]:
            count = await db.violations.count_documents({"severity": severity})
            severity_counts[severity] = count
        
        # المخالفات في آخر 24 ساعة
        yesterday = datetime.now(timezone.utc).replace(hour=0, minute=0, second=0, microsecond=0).isoformat()
        recent = await db.violations.count_documents({"timestamp": {"$gte": yesterday}})
        
        return {
            "total_violations": total,
            "by_severity": severity_counts,
            "recent_24h": recent
        }
    except Exception as e:
        logger.error(f"خطأ في إحصائيات المخالفات: {e}")
        raise HTTPException(status_code=500, detail=str(e))

# ====== إدارة السيرفر ======

@api_router.post("/shutdown")
async def shutdown_server(request: ShutdownRequest):
    """إيقاف السيرفر بشكل آمن (مع نسخة احتياطية اختيارية)"""
    try:
        backup_result = None
        
        if request.create_backup:
            logger.info("إنشاء نسخة احتياطية قبل الإيقاف...")
            backup_result = backup_system.create_backup(reason="shutdown")
            
            if not backup_result["success"]:
                raise HTTPException(
                    status_code=500,
                    detail=f"فشل إنشاء النسخة الاحتياطية: {backup_result['error']}"
                )
        
        logger.info(f"سيتم إيقاف السيرفر خلال {request.delay_seconds} ثوان...")
        
        # إيقاف السيرفر بعد تأخير
        import asyncio
        
        async def delayed_shutdown():
            await asyncio.sleep(request.delay_seconds)
            logger.info("إيقاف السيرفر...")
            os.kill(os.getpid(), signal.SIGTERM)
        
        asyncio.create_task(delayed_shutdown())
        
        return {
            "success": True,
            "message": f"سيتم إيقاف السيرفر خلال {request.delay_seconds} ثوان",
            "backup": backup_result
        }
    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"خطأ في إيقاف السيرفر: {e}")
        raise HTTPException(status_code=500, detail=str(e))

@api_router.get("/health")
async def health_check():
    """التحقق من صحة السيرفر"""
    try:
        # التحقق من MongoDB
        await db.command("ping")
        
        # معلومات النظام
        backups = backup_system.list_backups()
        violation_stats = await get_violation_stats()
        
        return {
            "status": "healthy",
            "database": "connected",
            "backups_count": len(backups),
            "violations": violation_stats
        }
    except Exception as e:
        logger.error(f"فشل فحص الصحة: {e}")
        raise HTTPException(status_code=503, detail="السيرفر غير متاح")

# Include the router in the main app
app.include_router(api_router)

app.add_middleware(
    CORSMiddleware,
    allow_credentials=True,
    allow_origins=os.environ.get('CORS_ORIGINS', '*').split(','),
    allow_methods=["*"],
    allow_headers=["*"],
)

# Configure logging
logging.basicConfig(
    level=logging.INFO,
    format='%(asctime)s - %(name)s - %(levelname)s - %(message)s'
)
logger = logging.getLogger(__name__)

@app.on_event("shutdown")
async def shutdown_db_client():
    client.close()