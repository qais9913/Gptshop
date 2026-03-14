const axios = require('axios');
const AdmZip = require('adm-zip');

// أنماط الكشف عن ملفات السيلف والميكر
class SelfMakerDetector {
  constructor(config) {
    this.config = config;
    
    this.pterodactylApp = axios.create({
      baseURL: config.pterodactyl.url,
      headers: {
        'Authorization': `Bearer ${config.pterodactyl.apiKey}`,
        'Content-Type': 'application/json',
        'Accept': 'application/json'
      },
      timeout: 30000
    });
    
    this.clientApiKey = config.pterodactyl.clientApiKey || null;
  }

  // كلمات مفتاحية للكشف عن ملفات السيلف
  getSelfPatterns() {
    return [
      // مكتبات سيلف بوت
      'discord.js-selfbot',
      'discord.js-selfbot-v13',
      'discord.js-selfbot-v14',
      'discord.py-self',
      'discord-selfbot',
      'pycord-self',
      'userbot',
      'userbot-v13',
      'userbot-v14',
      
      // كلمات عامة
      'selfbot',
      'self bot',
      'self-bot',
      'user bot',
      'discord self',
      'automation bot',
      'discord.client',
      'discordgo',
      'discord-self',
      
      // كلمات عربية
      'اوتو',
      'سيلف بوت',
      'سيلف'
    ];
  }

  // كلمات مفتاحية للكشف عن ملفات الميكر/نيوكر
  getMakerPatterns() {
    return [
      // مكتبات نيوكر و رايد
      'discord-nuker',
      'nuke-bot',
      'discord-raid',
      'raid-tool',
      'discord-crasher',
      'discord-destroyer',
      'discord-raider',
      
      // كلمات عامة
      'nuker',
      'raid',
      'raider',
      'spam bot',
      'mass ban',
      'mass kick',
      'server destroyer',
      'channel delete',
      'role delete',
      'webhook spam',
      'attack',
      'destroy',
      'crasher',
      
      // كلمات عربية
      'نيوكر',
      'ميكر',
      'هجوم',
      'تدمير'
    ];
  }

  // كلمات مفتاحية للكشف عن أدوات Mass DM / Broadcast
  getBroadcastPatterns() {
    return [
      'discord-mass-dm',
      'mass-dm',
      'discord-broadcast',
      'auto-broadcast',
      'global-broadcast',
      'discord-multicast',
      'bulk-message',
      'bulk-sender',
      'multi-sender',
      'dm-sender',
      'mass-sender',
      'mass dm',
      'برودكاست',
      'رسائل جماعية'
    ];
  }

  // كلمات مفتاحية للكشف عن أدوات بيع الأعضاء
  getMemberSellingPatterns() {
    return [
      'discord-member-adder',
      'member-adder',
      'member-booster',
      'discord-inviter',
      'auto-inviter',
      'discord-joiner',
      'member-joiner',
      'fake-members',
      'bot-members',
      'cheap-members',
      'real-members',
      'member-farm',
      'member-generator',
      'بيع اعضاء',
      'اضافة اعضاء'
    ];
  }

  // كلمات مفتاحية للكشف عن أدوات الأتمتة المشبوهة
  getAutomationPatterns() {
    return [
      'pyautogui',
      'autohotkey',
      'ahk',
      'robotjs',
      'keyboard',
      'mouse',
      'sendkeys',
      'auto-clicker',
      'macro-runner'
    ];
  }

  // كلمات مفتاحية للكشف عن سارقي التوكنات
  getTokenStealerPatterns() {
    return [
      'token-grabber',
      'token-stealer',
      'discord-token-grabber',
      'discord-token-logger',
      'account-stealer',
      'سرقة توكن'
    ];
  }

  // فحص النص حسب النوع
  detectByType(text, patterns, type) {
    if (!text) return { found: false, patterns: [] };
    
    const lowerText = text.toLowerCase();
    const foundPatterns = [];

    for (const pattern of patterns) {
      if (lowerText.includes(pattern.toLowerCase())) {
        foundPatterns.push(pattern);
      }
    }

    return { 
      found: foundPatterns.length > 0, 
      patterns: foundPatterns,
      type: type
    };
  }

  // فحص النص للكشف عن سيلف
  detectSelf(text) {
    return this.detectByType(text, this.getSelfPatterns(), 'self');
  }

  // فحص النص للكشف عن ميكر
  detectMaker(text) {
    return this.detectByType(text, this.getMakerPatterns(), 'maker');
  }

  // فحص النص للكشف عن broadcast
  detectBroadcast(text) {
    return this.detectByType(text, this.getBroadcastPatterns(), 'broadcast');
  }

  // فحص النص للكشف عن member selling
  detectMemberSelling(text) {
    return this.detectByType(text, this.getMemberSellingPatterns(), 'member-selling');
  }

  // فحص النص للكشف عن automation
  detectAutomation(text) {
    return this.detectByType(text, this.getAutomationPatterns(), 'automation');
  }

  // فحص النص للكشف عن token stealer
  detectTokenStealer(text) {
    return this.detectByType(text, this.getTokenStealerPatterns(), 'token-stealer');
  }

  // فحص شامل (جميع الأنواع)
  detectViolation(text) {
    const selfResult = this.detectSelf(text);
    const makerResult = this.detectMaker(text);
    const broadcastResult = this.detectBroadcast(text);
    const memberSellingResult = this.detectMemberSelling(text);
    const automationResult = this.detectAutomation(text);
    const tokenStealerResult = this.detectTokenStealer(text);

    // ترتيب الأولوية: token-stealer > maker > self > broadcast > member-selling > automation
    if (tokenStealerResult.found) {
      return tokenStealerResult;
    }
    if (makerResult.found) {
      return makerResult;
    }
    if (selfResult.found) {
      return selfResult;
    }
    if (broadcastResult.found) {
      return broadcastResult;
    }
    if (memberSellingResult.found) {
      return memberSellingResult;
    }
    if (automationResult.found) {
      return automationResult;
    }

    return { found: false, patterns: [] };
  }

  // التحقق إذا الملف يجب تجاهله
  shouldIgnoreFile(filename, filepath) {
    const ignoredDirs = ['node_modules', 'npm', '.npm', '.git', 'dist', 'build'];
    const ignoredExtensions = ['.png', '.jpg', '.jpeg', '.gif', '.ico', '.svg', '.ttf', '.woff', '.woff2'];
    
    for (const dir of ignoredDirs) {
      if (filepath.includes(`/${dir}/`) || filepath.startsWith(`${dir}/`)) {
        return true;
      }
    }
    
    for (const ext of ignoredExtensions) {
      if (filename.toLowerCase().endsWith(ext)) {
        return true;
      }
    }
    
    return false;
  }

  // الحصول على تفاصيل السيرفر
  async getServerDetails(serverId) {
    try {
      const response = await this.pterodactylApp.get(`/api/application/servers/${serverId}`);
      return {
        uuid: response.data.attributes.uuid,
        identifier: response.data.attributes.identifier,
        node: response.data.attributes.node
      };
    } catch (error) {
      console.error(`خطأ في جلب تفاصيل السيرفر ${serverId}:`, error.message);
      return null;
    }
  }

  // قراءة قائمة الملفات
  async getFilesList(serverId, dirPath = '/') {
    if (!this.clientApiKey) {
      return [];
    }

    try {
      const serverDetails = await this.getServerDetails(serverId);
      if (!serverDetails) return [];

      const clientApi = axios.create({
        baseURL: this.config.pterodactyl.url,
        headers: {
          'Authorization': `Bearer ${this.clientApiKey}`,
          'Content-Type': 'application/json',
          'Accept': 'application/json'
        },
        timeout: 30000
      });

      const response = await clientApi.get(
        `/api/client/servers/${serverDetails.identifier}/files/list`,
        {
          params: { directory: dirPath }
        }
      );

      return response.data.data || [];
    } catch (error) {
      if (error.response?.status === 404 || error.response?.status === 403) {
        return [];
      }
      console.error(`خطأ في جلب قائمة الملفات ${dirPath}:`, error.message);
      return [];
    }
  }

  // قراءة محتوى ملف
  async readFileContent(serverId, filePath) {
    if (!this.clientApiKey) {
      return null;
    }

    try {
      const serverDetails = await this.getServerDetails(serverId);
      if (!serverDetails) return null;

      const clientApi = axios.create({
        baseURL: this.config.pterodactyl.url,
        headers: {
          'Authorization': `Bearer ${this.clientApiKey}`,
          'Content-Type': 'application/json',
          'Accept': 'application/json'
        },
        timeout: 30000
      });

      const response = await clientApi.get(
        `/api/client/servers/${serverDetails.identifier}/files/contents`,
        {
          params: { file: filePath }
        }
      );

      return response.data;
    } catch (error) {
      if (error.response?.status !== 404) {
        console.error(`خطأ في قراءة الملف ${filePath}:`, error.message);
      }
      return null;
    }
  }

  // فحص ملف مضغوط
  async scanZipContent(content) {
    try {
      const zip = new AdmZip(Buffer.from(content));
      const zipEntries = zip.getEntries();
      const violations = [];

      for (const entry of zipEntries) {
        if (this.shouldIgnoreFile(entry.entryName, entry.entryName)) {
          continue;
        }

        // فحص اسم الملف
        const nameCheck = this.detectViolation(entry.entryName);
        if (nameCheck.found) {
          violations.push({
            type: 'zip_filename',
            path: entry.entryName,
            patterns: nameCheck.patterns,
            violationType: nameCheck.type
          });
        }

        // فحص محتوى الملفات النصية
        if (!entry.isDirectory && this.isTextFile(entry.entryName)) {
          try {
            const fileContent = entry.getData().toString('utf8');
            const contentCheck = this.detectViolation(fileContent);
            if (contentCheck.found) {
              violations.push({
                type: 'zip_content',
                path: entry.entryName,
                patterns: contentCheck.patterns,
                violationType: contentCheck.type
              });
            }
          } catch (e) {
            // تجاهل أخطاء فك الضغط
          }
        }
      }

      return violations;
    } catch (error) {
      console.error('خطأ في فحص الملف المضغوط:', error.message);
      return [];
    }
  }

  // فحص ملف واحد
  async scanFile(serverId, filePath) {
    try {
      const content = await this.readFileContent(serverId, filePath);
      if (!content) {
        return { found: false, patterns: [], skipped: true };
      }

      // فحص الملفات المضغوطة
      if (this.isCompressedFile(filePath)) {
        const zipViolations = await this.scanZipContent(content);
        if (zipViolations.length > 0) {
          return { 
            found: true, 
            patterns: zipViolations.flatMap(v => v.patterns), 
            zipViolations,
            type: zipViolations[0].violationType
          };
        }
      }

      // تحويل المحتوى إلى نص
      let textContent = content;
      if (typeof content !== 'string') {
        try {
          textContent = content.toString('utf8');
        } catch (e) {
          return { found: false, patterns: [], skipped: true };
        }
      }

      return this.detectViolation(textContent);
    } catch (error) {
      return { found: false, patterns: [], error: error.message };
    }
  }

  // فحص مجلد بشكل متكرر
  async scanDirectory(serverId, dirPath = '/', depth = 0) {
    if (depth > 5) return [];

    try {
      const files = await this.getFilesList(serverId, dirPath);
      const violations = [];

      for (const file of files) {
        const fileAttr = file.attributes;
        const fileName = fileAttr.name;
        const fullPath = dirPath === '/' ? `/${fileName}` : `${dirPath}/${fileName}`;

        if (this.shouldIgnoreFile(fileName, fullPath)) {
          continue;
        }

        // فحص اسم الملف
        const nameCheck = this.detectViolation(fileName);
        if (nameCheck.found) {
          violations.push({
            type: 'filename',
            path: fullPath,
            patterns: nameCheck.patterns,
            violationType: nameCheck.type
          });
        }

        // فحص المجلدات بشكل متكرر
        if (fileAttr.is_directory) {
          const subViolations = await this.scanDirectory(serverId, fullPath, depth + 1);
          violations.push(...subViolations);
        }
        
        // فحص محتوى الملفات
        else if (fileAttr.is_file) {
          if (this.isTextFile(fileName) || this.isCompressedFile(fileName)) {
            const contentCheck = await this.scanFile(serverId, fullPath);
            if (contentCheck.found) {
              if (contentCheck.zipViolations) {
                violations.push(...contentCheck.zipViolations);
              } else {
                violations.push({
                  type: 'file_content',
                  path: fullPath,
                  patterns: contentCheck.patterns,
                  violationType: contentCheck.type
                });
              }
            }
          }
        }
      }

      return violations;
    } catch (error) {
      console.error(`خطأ في فحص المجلد ${dirPath}:`, error.message);
      return [];
    }
  }

  // التحقق من أنواع الملفات
  isTextFile(filename) {
    const textExtensions = [
      '.js', '.py', '.txt', '.json', '.xml', '.html', '.css', '.md',
      '.yml', '.yaml', '.env', '.conf', '.config', '.ini', '.sh',
      '.java', '.cpp', '.c', '.h', '.cs', '.php', '.rb', '.go',
      '.ts', '.jsx', '.tsx', '.vue', '.sql', '.log', '.bat', '.cmd'
    ];
    return textExtensions.some(ext => filename.toLowerCase().endsWith(ext));
  }

  isCompressedFile(filename) {
    const compressedExtensions = ['.zip', '.rar', '.tar', '.gz', '.7z', '.tar.gz'];
    return compressedExtensions.some(ext => filename.toLowerCase().endsWith(ext));
  }

  // فحص السيرفر بالكامل
  async scanServer(serverId, serverName) {
    try {
      console.log(`🔍 فحص سيلف/ميكر للسيرفر: ${serverName} (ID: ${serverId})`);

      const allViolations = [];

      // فحص اسم السيرفر
      const nameCheck = this.detectViolation(serverName);
      if (nameCheck.found) {
        allViolations.push({
          type: 'server_name',
          patterns: nameCheck.patterns,
          violationType: nameCheck.type
        });
        console.log(`⚠️ مخالفة ${nameCheck.type} في اسم السيرفر: ${nameCheck.patterns.join(', ')}`);
      }

      // فحص الملفات
      if (this.clientApiKey) {
        console.log(`📂 جاري فحص ملفات السيرفر للكشف عن سيلف/ميكر...`);
        const fileViolations = await this.scanDirectory(serverId);
        
        if (fileViolations.length > 0) {
          console.log(`⚠️ تم اكتشاف ${fileViolations.length} مخالفة سيلف/ميكر في الملفات`);
        }
        
        allViolations.push(...fileViolations);
      }

      const result = {
        hasViolations: allViolations.length > 0,
        violations: allViolations,
        violationType: allViolations.length > 0 ? allViolations[0].violationType : null
      };

      if (allViolations.length > 0) {
        console.log(`❌ السيرفر ${serverName} يحتوي على ${allViolations.length} مخالفة سيلف/ميكر`);
      } else {
        console.log(`✅ السيرفر ${serverName} نظيف من سيلف/ميكر`);
      }

      return result;
    } catch (error) {
      console.error(`خطأ في فحص السيرفر ${serverId}:`, error.message);
      return {
        hasViolations: false,
        violations: [],
        error: error.message
      };
    }
  }

  // إيقاف السيرفر (suspend)
  async suspendServer(serverId) {
    try {
      await this.pterodactylApp.post(`/api/application/servers/${serverId}/suspend`);
      return { success: true };
    } catch (error) {
      console.error(`خطأ في إيقاف السيرفر ${serverId}:`, error.message);
      return { success: false, error: error.message };
    }
  }
}

module.exports = SelfMakerDetector;