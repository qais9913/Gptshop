// نظام حماية من spam
class AntiSpam {
  constructor() {
    this.userCooldowns = new Map();
    this.commandCooldown = 3000; // 3 ثواني بين كل أمر
    this.maxWarnings = 3;
    this.userWarnings = new Map();
  }

  // التحقق من spam
  checkSpam(userId) {
    const now = Date.now();
    const userCooldown = this.userCooldowns.get(userId);

    if (userCooldown && now < userCooldown) {
      // المستخدم في cooldown
      const warnings = this.userWarnings.get(userId) || 0;
      this.userWarnings.set(userId, warnings + 1);

      if (warnings >= this.maxWarnings) {
        return { isSpam: true, action: 'timeout', message: '⛔ تم حظرك مؤقتاً بسبب الـ spam!' };
      }

      return { 
        isSpam: true, 
        action: 'warn', 
        message: `⚠️ انتظر قليلاً! (تحذير ${warnings + 1}/${this.maxWarnings})`,
        timeLeft: Math.ceil((userCooldown - now) / 1000)
      };
    }

    // تحديث الـ cooldown
    this.userCooldowns.set(userId, now + this.commandCooldown);
    
    // مسح التحذيرات بعد وقت
    setTimeout(() => {
      this.userWarnings.delete(userId);
    }, 60000); // مسح بعد دقيقة

    return { isSpam: false };
  }

  // إزالة cooldown يدوياً (للأدمن)
  removeCooldown(userId) {
    this.userCooldowns.delete(userId);
    this.userWarnings.delete(userId);
  }

  // الحصول على معلومات المستخدم
  getUserInfo(userId) {
    const cooldown = this.userCooldowns.get(userId);
    const warnings = this.userWarnings.get(userId) || 0;
    const timeLeft = cooldown ? Math.ceil((cooldown - Date.now()) / 1000) : 0;

    return { warnings, timeLeft };
  }
}

module.exports = new AntiSpam();
