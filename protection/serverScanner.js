const axios = require('axios');
const bannedWords = require('./bannedWords');
const path = require('path');
const AdmZip = require('adm-zip');

class ServerScanner {
  constructor(config) {
    this.config = config;
    
    // Application API للإدارة والقراءة
    this.pterodactylApp = axios.create({
      baseURL: config.pterodactyl.url,
      headers: {
        'Authorization': `Bearer ${config.pterodactyl.apiKey}`,
        'Content-Type': 'application/json',
        'Accept': 'application/json'
      },
      timeout: 30000 // 30 ثانية timeout
    });
    
    // Client API Key - مطلوب لقراءة الملفات
    this.clientApiKey = config.pterodactyl.clientApiKey || null;
    
    if (this.clientApiKey) {
      console.log('✅ نظام الفحص جاهز - يفحص أسماء + ملفات السيرفرات');
    } else {
      console.log('⚠️ نظام الفحص جاهز - يفحص أسماء السيرفرات فقط (أضف clientApiKey لفحص الملفات)');
    }
  }

  // التحقق من النص إذا يحتوي على كلمات محظورة
  containsBannedWords(text) {
    if (!text) return { found: false, words: [] };
    
    const lowerText = text.toLowerCase();
    const foundWords = [];

    for (const word of bannedWords) {
      if (lowerText.includes(word.toLowerCase())) {
        foundWords.push(word);
      }
    }

    return { 
      found: foundWords.length > 0, 
      words: foundWords 
    };
  }

  // التحقق إذا الملف يجب تجاهله
  shouldIgnoreFile(filename, filepath) {
    const ignoredDirs = ['node_modules', 'npm', '.npm', '.git', 'dist', 'build'];
    const ignoredExtensions = ['.png', '.jpg', '.jpeg', '.gif', '.ico', '.svg', '.ttf', '.woff', '.woff2'];
    
    // تجاهل المجلدات المحددة
    for (const dir of ignoredDirs) {
      if (filepath.includes(`/${dir}/`) || filepath.startsWith(`${dir}/`)) {
        return true;
      }
    }
    
    // تجاهل الامتدادات المحددة
    for (const ext of ignoredExtensions) {
      if (filename.toLowerCase().endsWith(ext)) {
        return true;
      }
    }
    
    return false;
  }

  // فحص محتوى ملف مضغوط
  async scanZipContent(content) {
    try {
      const zip = new AdmZip(Buffer.from(content));
      const zipEntries = zip.getEntries();
      const violations = [];

      for (const entry of zipEntries) {
        // تجاهل node_modules
        if (this.shouldIgnoreFile(entry.entryName, entry.entryName)) {
          continue;
        }

        // فحص اسم الملف
        const nameCheck = this.containsBannedWords(entry.entryName);
        if (nameCheck.found) {
          violations.push({
            type: 'zip_filename',
            path: entry.entryName,
            words: nameCheck.words
          });
        }

        // فحص محتوى الملفات النصية داخل الملف المضغوط
        if (!entry.isDirectory && this.isTextFile(entry.entryName)) {
          try {
            const fileContent = entry.getData().toString('utf8');
            const contentCheck = this.containsBannedWords(fileContent);
            if (contentCheck.found) {
              violations.push({
                type: 'zip_content',
                path: entry.entryName,
                words: contentCheck.words
              });
            }
          } catch (e) {
            // تجاهل الأخطاء في فك ضغط ملفات معينة
          }
        }
      }

      return violations;
    } catch (error) {
      console.error('خطأ في فحص الملف المضغوط:', error.message);
      return [];
    }
  }

  // الحصول على UUID السيرفر من Application API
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

  // قراءة قائمة الملفات باستخدام Client API
  async getFilesList(serverId, dirPath = '/') {
    // إذا ما في Client API Key، نرجع فارغ
    if (!this.clientApiKey) {
      return [];
    }

    try {
      const serverDetails = await this.getServerDetails(serverId);
      if (!serverDetails) return [];

      // استخدام Client API مع Client Key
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

  // طريقة بديلة: عندما لا يتوفر Client API
  async getFilesListAlternative(serverId, dirPath = '/') {
    console.log(`⚠️ لا يمكن قراءة ملفات السيرفر ${serverId} - يرجى إضافة clientApiKey في config.json`);
    return [];
  }

  // قراءة محتوى ملف باستخدام Client API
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

      // محاولة قراءة الملف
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

  // فحص ملف واحد
  async scanFile(serverId, filePath) {
    try {
      const content = await this.readFileContent(serverId, filePath);
      if (!content) {
        return { found: false, words: [], skipped: true };
      }

      // إذا كان ملف مضغوط
      if (this.isCompressedFile(filePath)) {
        const zipViolations = await this.scanZipContent(content);
        if (zipViolations.length > 0) {
          return { 
            found: true, 
            words: zipViolations.flatMap(v => v.words), 
            zipViolations 
          };
        }
      }

      // تحويل المحتوى إلى نص
      let textContent = content;
      if (typeof content !== 'string') {
        try {
          textContent = content.toString('utf8');
        } catch (e) {
          return { found: false, words: [], skipped: true };
        }
      }

      // فحص المحتوى
      return this.containsBannedWords(textContent);
    } catch (error) {
      return { found: false, words: [], error: error.message };
    }
  }

  // فحص مجلد بشكل متكرر
  async scanDirectory(serverId, dirPath = '/', depth = 0) {
    if (depth > 5) return []; // حد أقصى 5 مستويات

    try {
      const files = await this.getFilesList(serverId, dirPath);
      const violations = [];

      for (const file of files) {
        const fileAttr = file.attributes;
        const fileName = fileAttr.name;
        const fullPath = dirPath === '/' ? `/${fileName}` : `${dirPath}/${fileName}`;

        // تجاهل الملفات المحددة
        if (this.shouldIgnoreFile(fileName, fullPath)) {
          continue;
        }

        // فحص اسم الملف
        const nameCheck = this.containsBannedWords(fileName);
        if (nameCheck.found) {
          violations.push({
            type: 'filename',
            path: fullPath,
            words: nameCheck.words
          });
        }

        // إذا كان مجلد، فحص بشكل متكرر
        if (fileAttr.is_directory) {
          const subViolations = await this.scanDirectory(serverId, fullPath, depth + 1);
          violations.push(...subViolations);
        }
        
        // إذا كان ملف نصي أو مضغوط، فحص محتواه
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
                  words: contentCheck.words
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

  // التحقق إذا كان الملف نصي
  isTextFile(filename) {
    const textExtensions = [
      '.js', '.py', '.txt', '.json', '.xml', '.html', '.css', '.md',
      '.yml', '.yaml', '.env', '.conf', '.config', '.ini', '.sh',
      '.java', '.cpp', '.c', '.h', '.cs', '.php', '.rb', '.go',
      '.ts', '.jsx', '.tsx', '.vue', '.sql', '.log', '.bat', '.cmd'
    ];

    return textExtensions.some(ext => filename.toLowerCase().endsWith(ext));
  }

  // التحقق إذا كان الملف مضغوط
  isCompressedFile(filename) {
    const compressedExtensions = ['.zip', '.rar', '.tar', '.gz', '.7z', '.tar.gz'];
    return compressedExtensions.some(ext => filename.toLowerCase().endsWith(ext));
  }

  // فحص السيرفر بالكامل (محسّن - يفحص جميع السيرفرات لجميع المستخدمين)
  async scanServer(serverId, serverName, ownerId, UserAccount = null) {
    try {
      console.log(`🔍 بدء فحص السيرفر: ${serverName} (ID: ${serverId}) - المالك: ${ownerId}`);

      // فحص اسم السيرفر
      const nameCheck = this.containsBannedWords(serverName);
      const allViolations = [];

      if (nameCheck.found) {
        allViolations.push({
          type: 'server_name',
          words: nameCheck.words
        });
        console.log(`⚠️ مخالفة في اسم السيرفر: ${nameCheck.words.join(', ')}`);
      }

      // فحص الملفات والمجلدات (فقط إذا يوجد Client API Key)
      if (this.clientApiKey) {
        console.log(`📂 جاري فحص ملفات السيرفر...`);
        const fileViolations = await this.scanDirectory(serverId);
        
        if (fileViolations.length > 0) {
          console.log(`⚠️ تم اكتشاف ${fileViolations.length} مخالفة في الملفات`);
        }
        
        allViolations.push(...fileViolations);
      } else {
        console.log(`⚠️ تخطي فحص الملفات (clientApiKey غير موجود)`);
      }

      const result = {
        serverId,
        serverName,
        ownerId,
        hasViolations: allViolations.length > 0,
        violations: allViolations,
        scannedAt: new Date().toISOString()
      };

      if (allViolations.length > 0) {
        console.log(`❌ السيرفر ${serverName} يحتوي على ${allViolations.length} مخالفة`);
      } else {
        console.log(`✅ السيرفر ${serverName} نظيف - لا توجد مخالفات`);
      }

      return result;
    } catch (error) {
      console.error(`خطأ في فحص السيرفر ${serverId}:`, error.message);
      return {
        serverId,
        serverName,
        ownerId,
        hasViolations: false,
        violations: [],
        error: error.message,
        scannedAt: new Date().toISOString()
      };
    }
  }

  // حذف السيرفر
  async deleteServer(serverId) {
    try {
      await this.pterodactylApp.delete(`/api/application/servers/${serverId}`);
      return { success: true };
    } catch (error) {
      console.error(`خطأ في حذف السيرفر ${serverId}:`, error.message);
      return { success: false, error: error.message };
    }
  }
}

module.exports = ServerScanner;
