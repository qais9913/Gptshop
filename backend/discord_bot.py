import discord
from discord.ext import commands
import asyncio
import os
import sys
from pathlib import Path
import logging

# إضافة مسار backend للـ imports
sys.path.append(str(Path(__file__).parent))

from backup_system import backup_system
from protection_system import protection_system

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger(__name__)

# Bot intents
intents = discord.Intents.default()
intents.message_content = True
intents.guilds = True

bot = commands.Bot(command_prefix='!', intents=intents)

@bot.event
async def on_ready():
    logger.info(f'✅ البوت متصل: {bot.user.name}')
    await bot.change_presence(activity=discord.Game(name="مراقبة السيرفر"))

@bot.command(name='backup')
async def backup_command(ctx):
    """عمل نسخة احتياطية فورية"""
    await ctx.send("⏳ جاري إنشاء نسخة احتياطية...")
    
    result = backup_system.create_backup(reason="manual")
    
    if result["success"]:
        embed = discord.Embed(
            title="✅ تم إنشاء النسخة الاحتياطية",
            color=discord.Color.green()
        )
        embed.add_field(name="اسم الملف", value=result["filename"], inline=False)
        embed.add_field(name="الحجم", value=f"{result['size_mb']} MB", inline=False)
        embed.add_field(name="المسار", value=result["path"], inline=False)
        await ctx.send(embed=embed)
    else:
        await ctx.send(f"❌ فشل إنشاء النسخة الاحتياطية: {result['error']}")

@bot.command(name='stop')
async def stop_server(ctx):
    """إيقاف السيرفر مع نسخة احتياطية تلقائية"""
    await ctx.send("⚠️ جاري إيقاف السيرفر...")
    
    # عمل نسخة احتياطية أولاً
    await ctx.send("📦 إنشاء نسخة احتياطية قبل الإيقاف...")
    result = backup_system.create_backup(reason="shutdown")
    
    if result["success"]:
        embed = discord.Embed(
            title="✅ تم إنشاء نسخة احتياطية قبل الإيقاف",
            color=discord.Color.orange()
        )
        embed.add_field(name="اسم الملف", value=result["filename"], inline=False)
        embed.add_field(name="الحجم", value=f"{result['size_mb']} MB", inline=False)
        await ctx.send(embed=embed)
        
        await ctx.send("🛑 سيتم إيقاف السيرفر خلال 5 ثوان...")
        await asyncio.sleep(5)
        
        # إيقاف البوت والسيرفر
        await bot.close()
        os.system('sudo supervisorctl stop backend')
        sys.exit(0)
    else:
        await ctx.send(f"❌ فشلت النسخة الاحتياطية. لن يتم إيقاف السيرفر: {result['error']}")

@bot.command(name='status')
async def server_status(ctx):
    """حالة السيرفر والنسخ الاحتياطية"""
    backups = backup_system.list_backups()
    violation_stats = protection_system.get_violation_stats()
    
    embed = discord.Embed(
        title="📊 حالة السيرفر",
        color=discord.Color.blue()
    )
    
    embed.add_field(
        name="📦 النسخ الاحتياطية",
        value=f"عدد النسخ: {len(backups)}",
        inline=True
    )
    
    embed.add_field(
        name="🛡️ المخالفات",
        value=f"الإجمالي: {violation_stats['total_violations']}\nاليوم: {violation_stats['recent_violations']}",
        inline=True
    )
    
    if backups:
        last_backup = backups[0]
        embed.add_field(
            name="آخر نسخة احتياطية",
            value=f"{last_backup['filename']}\n{last_backup['size_mb']} MB",
            inline=False
        )
    
    await ctx.send(embed=embed)

@bot.command(name='violations')
async def check_violations(ctx):
    """عرض آخر المخالفات"""
    violations = protection_system.get_violations(limit=10)
    
    if not violations:
        await ctx.send("✅ لا توجد مخالفات مسجلة")
        return
    
    embed = discord.Embed(
        title="⚠️ آخر المخالفات",
        color=discord.Color.red()
    )
    
    for i, v in enumerate(violations[-5:], 1):  # آخر 5 مخالفات
        timestamp = v.timestamp.strftime("%Y-%m-%d %H:%M")
        embed.add_field(
            name=f"{i}. {v.violation_type} ({v.severity})",
            value=f"المصدر: {v.source}\nالوقت: {timestamp}\n{v.content[:50]}...",
            inline=False
        )
    
    await ctx.send(embed=embed)

@bot.command(name='check')
async def check_content(ctx, *, content: str):
    """فحص محتوى للتأكد من عدم وجود مخالفات"""
    result = protection_system.check_content(content, source=str(ctx.author))
    
    if result["is_violation"]:
        embed = discord.Embed(
            title="⚠️ تم اكتشاف مخالفة",
            color=discord.Color.red()
        )
        embed.add_field(name="الخطورة", value=result["severity"], inline=True)
        embed.add_field(name="الإجراء", value=result["action_required"], inline=True)
        
        violations_text = "\n".join([f"• {v['type']}: {v['details']}" for v in result["violations"]])
        embed.add_field(name="التفاصيل", value=violations_text, inline=False)
    else:
        embed = discord.Embed(
            title="✅ المحتوى آمن",
            description="لم يتم اكتشاف أي مخالفات",
            color=discord.Color.green()
        )
    
    await ctx.send(embed=embed)

@bot.command(name='backups')
async def list_backups(ctx):
    """عرض قائمة النسخ الاحتياطية"""
    backups = backup_system.list_backups()
    
    if not backups:
        await ctx.send("📦 لا توجد نسخ احتياطية")
        return
    
    embed = discord.Embed(
        title="📦 النسخ الاحتياطية المتوفرة",
        color=discord.Color.blue()
    )
    
    for backup in backups[:10]:  # أول 10 نسخ
        embed.add_field(
            name=backup['filename'],
            value=f"الحجم: {backup['size_mb']} MB\nالتاريخ: {backup['created']}",
            inline=False
        )
    
    await ctx.send(embed=embed)

@bot.command(name='help_ar')
async def help_command(ctx):
    """عرض قائمة الأوامر"""
    embed = discord.Embed(
        title="📋 قائمة الأوامر",
        description="أوامر إدارة السيرفر",
        color=discord.Color.purple()
    )
    
    commands_list = [
        ("!backup", "عمل نسخة احتياطية فورية"),
        ("!stop", "إيقاف السيرفر (مع نسخة احتياطية)"),
        ("!status", "عرض حالة السيرفر"),
        ("!violations", "عرض آخر المخالفات"),
        ("!check <محتوى>", "فحص محتوى للمخالفات"),
        ("!backups", "عرض النسخ الاحتياطية"),
        ("!help_ar", "عرض هذه القائمة")
    ]
    
    for cmd, desc in commands_list:
        embed.add_field(name=cmd, value=desc, inline=False)
    
    await ctx.send(embed=embed)

@bot.event
async def on_message(message):
    # تجاهل رسائل البوت نفسه
    if message.author == bot.user:
        return
    
    # فحص المحتوى تلقائياً
    if not message.content.startswith('!'):
        result = protection_system.check_content(message.content, source=str(message.author))
        
        if result["is_violation"] and result["severity"] in ["high", "critical"]:
            await message.delete()
            await message.channel.send(
                f"⚠️ {message.author.mention} تم حذف رسالتك لاحتوائها على محتوى مخالف!"
            )
            logger.warning(f"تم حذف رسالة من {message.author}: {result['violations']}")
    
    await bot.process_commands(message)

def run_bot():
    """تشغيل البوت"""
    token = os.getenv('DISCORD_BOT_TOKEN')
    
    if not token:
        logger.error("❌ لم يتم العثور على DISCORD_BOT_TOKEN في متغيرات البيئة")
        logger.info("💡 أضف التوكن في ملف .env: DISCORD_BOT_TOKEN=your_token_here")
        return
    
    try:
        bot.run(token)
    except Exception as e:
        logger.error(f"❌ خطأ في تشغيل البوت: {e}")

if __name__ == "__main__":
    run_bot()
