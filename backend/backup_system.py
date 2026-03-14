import os
import zipfile
import shutil
from datetime import datetime
from pathlib import Path
import logging

logger = logging.getLogger(__name__)

class BackupSystem:
    def __init__(self, backup_dir="/app/backups"):
        self.backup_dir = Path(backup_dir)
        self.backup_dir.mkdir(exist_ok=True)
        self.excluded_dirs = ['node_modules', '__pycache__', '.git', 'backups', 'venv']
        self.excluded_files = ['.env', '*.pyc', '*.log']
    
    def create_backup(self, reason="manual"):
        """إنشاء نسخة احتياطية كاملة"""
        timestamp = datetime.now().strftime("%Y%m%d_%H%M%S")
        backup_filename = f"backup_{reason}_{timestamp}.zip"
        backup_path = self.backup_dir / backup_filename
        
        logger.info(f"بدء إنشاء نسخة احتياطية: {backup_filename}")
        
        try:
            with zipfile.ZipFile(backup_path, 'w', zipfile.ZIP_DEFLATED) as zipf:
                # المجلد الرئيسي
                app_dir = Path('/app')
                
                for root, dirs, files in os.walk(app_dir):
                    root_path = Path(root)
                    
                    # تجاهل المجلدات المستثناة
                    dirs[:] = [d for d in dirs if d not in self.excluded_dirs]
                    
                    # تجاهل مجلد backups نفسه
                    if 'backups' in root_path.parts:
                        continue
                    
                    for file in files:
                        file_path = root_path / file
                        
                        # تجاهل الملفات المستثناة
                        if any(file.endswith(ext.replace('*', '')) for ext in self.excluded_files):
                            continue
                        
                        # إضافة الملف للأرشيف
                        arcname = file_path.relative_to(app_dir)
                        try:
                            zipf.write(file_path, arcname)
                        except Exception as e:
                            logger.warning(f"تعذر إضافة الملف {file_path}: {e}")
            
            backup_size = backup_path.stat().st_size / (1024 * 1024)  # MB
            logger.info(f"تم إنشاء النسخة الاحتياطية بنجاح: {backup_filename} ({backup_size:.2f} MB)")
            
            # حذف النسخ القديمة (الاحتفاظ بآخر 10 نسخ فقط)
            self.cleanup_old_backups(keep_count=10)
            
            return {
                "success": True,
                "filename": backup_filename,
                "size_mb": round(backup_size, 2),
                "path": str(backup_path)
            }
            
        except Exception as e:
            logger.error(f"خطأ في إنشاء النسخة الاحتياطية: {e}")
            return {
                "success": False,
                "error": str(e)
            }
    
    def cleanup_old_backups(self, keep_count=10):
        """حذف النسخ القديمة"""
        try:
            backups = sorted(self.backup_dir.glob("backup_*.zip"), key=os.path.getmtime)
            
            if len(backups) > keep_count:
                for old_backup in backups[:-keep_count]:
                    old_backup.unlink()
                    logger.info(f"تم حذف النسخة القديمة: {old_backup.name}")
        except Exception as e:
            logger.error(f"خطأ في حذف النسخ القديمة: {e}")
    
    def list_backups(self):
        """عرض قائمة النسخ الاحتياطية"""
        backups = []
        for backup_file in sorted(self.backup_dir.glob("backup_*.zip"), key=os.path.getmtime, reverse=True):
            stat = backup_file.stat()
            backups.append({
                "filename": backup_file.name,
                "size_mb": round(stat.st_size / (1024 * 1024), 2),
                "created": datetime.fromtimestamp(stat.st_mtime).isoformat(),
                "path": str(backup_file)
            })
        return backups
    
    def restore_backup(self, backup_filename):
        """استعادة نسخة احتياطية"""
        backup_path = self.backup_dir / backup_filename
        
        if not backup_path.exists():
            return {"success": False, "error": "النسخة الاحتياطية غير موجودة"}
        
        try:
            # إنشاء مجلد مؤقت للاستعادة
            restore_dir = Path("/app/restore_temp")
            restore_dir.mkdir(exist_ok=True)
            
            with zipfile.ZipFile(backup_path, 'r') as zipf:
                zipf.extractall(restore_dir)
            
            logger.info(f"تم استعادة النسخة الاحتياطية: {backup_filename}")
            
            return {
                "success": True,
                "message": "تم الاستعادة في /app/restore_temp"
            }
        except Exception as e:
            logger.error(f"خطأ في استعادة النسخة الاحتياطية: {e}")
            return {"success": False, "error": str(e)}

# Instance عالمي
backup_system = BackupSystem()
