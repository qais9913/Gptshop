from pydantic import BaseModel, Field
from typing import List, Optional
from datetime import datetime, timezone
import uuid
import re
import logging

logger = logging.getLogger(__name__)

class ViolationRecord(BaseModel):
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    content: str
    violation_type: str
    severity: str  # low, medium, high, critical
    timestamp: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))
    source: str  # user_id, ip, etc
    action_taken: Optional[str] = None

class ProtectionSystem:
    def __init__(self):
        # قائمة الكلمات المحظورة (يمكن توسيعها)
        self.banned_words = [
            # أمثلة - يجب تخصيصها حسب الحاجة
            "spam", "hack", "exploit", "abuse", "scam",
            # إضافة كلمات عربية محظورة
            "احتيال", "اختراق", "سبام", "نصب"
        ]
        
        # أنماط regex للكشف عن محتوى مشبوه
        self.suspicious_patterns = [
            r'\b\d{16}\b',  # أرقام بطاقات ائتمان محتملة
            r'(?:http[s]?://)?(?:www\.)?bit\.ly/\w+',  # روابط مختصرة مشبوهة
            r'(?i)(password|passwd|pwd)\s*[:=]\s*\S+',  # كلمات مرور
        ]
        
        self.violation_db = []  # يمكن استبدالها بـ MongoDB
    
    def check_content(self, content: str, source: str = "unknown") -> dict:
        """فحص المحتوى للكشف عن المخالفات"""
        violations = []
        
        # 1. فحص الكلمات المحظورة
        content_lower = content.lower()
        for word in self.banned_words:
            if word.lower() in content_lower:
                violations.append({
                    "type": "banned_word",
                    "severity": "medium",
                    "details": f"كلمة محظورة: {word}"
                })
        
        # 2. فحص الأنماط المشبوهة
        for pattern in self.suspicious_patterns:
            if re.search(pattern, content):
                violations.append({
                    "type": "suspicious_pattern",
                    "severity": "high",
                    "details": f"نمط مشبوه تم اكتشافه"
                })
        
        # 3. فحص الروابط الضارة
        url_pattern = r'http[s]?://(?:[a-zA-Z]|[0-9]|[$-_@.&+]|[!*\\(\\),]|(?:%[0-9a-fA-F][0-9a-fA-F]))+'
        urls = re.findall(url_pattern, content)
        if len(urls) > 5:  # أكثر من 5 روابط قد يكون spam
            violations.append({
                "type": "excessive_links",
                "severity": "medium",
                "details": f"عدد كبير من الروابط: {len(urls)}"
            })
        
        # 4. فحص التكرار المفرط
        words = content.split()
        if len(words) > 10:
            word_counts = {}
            for word in words:
                word_counts[word] = word_counts.get(word, 0) + 1
            
            max_repeat = max(word_counts.values()) if word_counts else 0
            if max_repeat > len(words) * 0.3:  # إذا تكررت كلمة أكثر من 30%
                violations.append({
                    "type": "excessive_repetition",
                    "severity": "low",
                    "details": "تكرار مفرط للكلمات"
                })
        
        # تسجيل المخالفات
        is_violation = len(violations) > 0
        
        if is_violation:
            max_severity = self._get_max_severity(violations)
            violation_record = ViolationRecord(
                content=content[:200],  # حفظ أول 200 حرف فقط
                violation_type=", ".join([v["type"] for v in violations]),
                severity=max_severity,
                source=source,
                action_taken="logged"
            )
            self.violation_db.append(violation_record)
            logger.warning(f"مخالفة تم اكتشافها من {source}: {violation_record.violation_type}")
        
        return {
            "is_violation": is_violation,
            "violations": violations,
            "severity": self._get_max_severity(violations) if violations else "none",
            "action_required": self._get_action(violations) if violations else "none"
        }
    
    def _get_max_severity(self, violations: List[dict]) -> str:
        """الحصول على أعلى درجة خطورة"""
        severity_order = {"critical": 4, "high": 3, "medium": 2, "low": 1}
        max_sev = "low"
        max_val = 0
        
        for v in violations:
            sev = v.get("severity", "low")
            if severity_order.get(sev, 0) > max_val:
                max_val = severity_order[sev]
                max_sev = sev
        
        return max_sev
    
    def _get_action(self, violations: List[dict]) -> str:
        """تحديد الإجراء المطلوب"""
        max_severity = self._get_max_severity(violations)
        
        actions = {
            "critical": "block_and_ban",
            "high": "block_and_warn",
            "medium": "warn",
            "low": "log"
        }
        
        return actions.get(max_severity, "log")
    
    def get_violations(self, limit: int = 100) -> List[ViolationRecord]:
        """الحصول على المخالفات المسجلة"""
        return self.violation_db[-limit:]
    
    def get_violation_stats(self) -> dict:
        """إحصائيات المخالفات"""
        total = len(self.violation_db)
        
        by_severity = {"low": 0, "medium": 0, "high": 0, "critical": 0}
        for v in self.violation_db:
            by_severity[v.severity] = by_severity.get(v.severity, 0) + 1
        
        return {
            "total_violations": total,
            "by_severity": by_severity,
            "recent_violations": len([v for v in self.violation_db if (datetime.now(timezone.utc) - v.timestamp).days < 1])
        }

# Instance عالمي
protection_system = ProtectionSystem()
