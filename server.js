const path = require('path');
const fs = require('fs');
const express = require('express');
const bcrypt = require('bcryptjs');
const multer = require('multer');

const WebUser = require('./schema/webUserSchema');
const VerificationCode = require('./schema/verificationCodeSchema');
const ServerModel = require('./schema/serverSchema');
const Product = require('./schema/productSchema');
const PurchaseItem = require('./schema/purchaseItemSchema');
const AdminLog = require('./schema/adminLogSchema');

const {
  buildPanelServerUrl,
  msToReadable,
  addDays,
  pteroReinstallBuild,
  pteroRenameServer,
  pteroDeleteServer,
  pteroSuspendServer,
  pteroUnsuspendServer
} = require('./services/systemService');

module.exports = function startWebServer(services) {
  const {
    app,
    config,
    ensureWebUser,
    createVerificationCode,
    pteroCreateServer
  } = services;

  const uploadDir = path.join(__dirname, 'uploads');
  if (!fs.existsSync(uploadDir)) fs.mkdirSync(uploadDir, { recursive: true });

  const storage = multer.diskStorage({
    destination: (req, file, cb) => cb(null, uploadDir),
    filename: (req, file, cb) => {
      const ext = path.extname(file.originalname || '');
      const base = path.basename(file.originalname || 'file', ext).replace(/[^\w.-]/g, '_');
      cb(null, `${Date.now()}_${base}${ext}`);
    }
  });

  const upload = multer({
    storage,
    limits: { fileSize: 1024 * 1024 * 250 }
  });

  app.use(express.json({ limit: '5mb' }));
  app.use(express.urlencoded({ extended: true }));
  app.use(express.static(path.join(__dirname, 'public')));
  app.use('/uploads', express.static(uploadDir));

  function getPlans() {
    const plansPath = path.join(__dirname, 'plans.json');
    return fs.existsSync(plansPath)
      ? JSON.parse(fs.readFileSync(plansPath, 'utf8'))
      : [];
  }

  function savePlans(plans) {
    const plansPath = path.join(__dirname, 'plans.json');
    fs.writeFileSync(plansPath, JSON.stringify(plans, null, 2), 'utf8');
  }

  function getConfigPath() {
    return path.join(__dirname, 'config.json');
  }

  function saveConfigFile(nextConfig) {
    fs.writeFileSync(getConfigPath(), JSON.stringify(nextConfig, null, 2), 'utf8');
  }

  function isOwnerDiscordId(discordId) {
    return String(discordId) === String(config.ownerDiscordId);
  }

  function isAdminUser(user) {
    if (!user) return false;
    if (isOwnerDiscordId(user.discordId)) return true;
    return Array.isArray(user.adminRoles) && user.adminRoles.includes('full');
  }

  async function writeAdminLog(actorDiscordId, action, targetDiscordId = '', payload = {}) {
    try {
      await AdminLog.create({
        actorDiscordId: String(actorDiscordId),
        action,
        targetDiscordId: String(targetDiscordId || ''),
        payload
      });
    } catch (error) {
      console.error('[admin-log]', error.message);
    }
  }

  function authMiddleware(req, res, next) {
    const discordId = req.headers['x-discord-id'];
    const sessionToken = req.headers['x-session-token'];

    if (!discordId || !sessionToken) {
      return res.status(401).json({ ok: false, message: 'Unauthorized' });
    }

    WebUser.findOne({
      discordId: String(discordId),
      sessionToken: String(sessionToken)
    })
      .then(user => {
        if (!user) {
          return res.status(401).json({ ok: false, message: 'Unauthorized' });
        }
        req.webUser = user;
        next();
      })
      .catch(() => res.status(500).json({ ok: false, message: 'Server error' }));
  }

  function adminMiddleware(req, res, next) {
    if (!isAdminUser(req.webUser)) {
      return res.status(403).json({ ok: false, message: 'غير مسموح' });
    }
    next();
  }

  function makeToken() {
    return Math.random().toString(36).slice(2) + Date.now().toString(36);
  }

  function calculateCreditWithTax(amount) {
    const perCoin = Number(config?.website?.coinCreditMultiplier || 1);
    const taxMultiplier = Number(config?.website?.creditTaxMultiplier || 1);
    return Math.ceil(Number(amount || 0) * perCoin * taxMultiplier);
  }

  function sanitizeCustomSpecs(basePlan, customSpecs = {}) {
    const minCpu = Number(basePlan.cpu || 0);
    const minMemory = Number(basePlan.memory || 0);
    const minDisk = Number(basePlan.disk || 0);

    const cpu = Math.max(minCpu, Number(customSpecs.cpu || minCpu));
    const memory = Math.max(minMemory, Number(customSpecs.memory || minMemory));
    const disk = Math.max(minDisk, Number(customSpecs.disk || minDisk));

    return { cpu, memory, disk };
  }

  function calculatePurchasePrice(plan, durationType, customSpecs) {
    const weekMultiplier = Number(config.website?.weekMultiplier || 1);
    const monthMultiplier = Number(config.website?.monthMultiplier || 4);

    const baseWeekPrice = Number(plan.priceCoins || 0);
    const extraCpuPrice =
      Number(config.website?.upgradePricing?.cpuPerUnit || 0) *
      Math.max(0, customSpecs.cpu - Number(plan.cpu || 0));

    const extraMemoryPrice =
      Number(config.website?.upgradePricing?.memoryPerUnit || 0) *
      Math.max(0, customSpecs.memory - Number(plan.memory || 0));

    const extraDiskPrice =
      Number(config.website?.upgradePricing?.diskPerUnit || 0) *
      Math.max(0, customSpecs.disk - Number(plan.disk || 0));

    const weekPrice = baseWeekPrice + extraCpuPrice + extraMemoryPrice + extraDiskPrice;

    return durationType === 'month'
      ? Math.ceil(weekPrice * monthMultiplier)
      : Math.ceil(weekPrice * weekMultiplier);
  }

  function normalizePlan(plan) {
    return {
      id: String(plan.id),
      name: String(plan.name),
      priceCoins: Number(plan.priceCoins || 0),
      cpu: Number(plan.cpu || 0),
      memory: Number(plan.memory || 0),
      disk: Number(plan.disk || 0),
      databases: Number(plan.databases || 1),
      backups: Number(plan.backups || 1),
      allocations: Number(plan.allocations || 1),
      location: Number(plan.location || config.defaultLocation || 1),
      nest: Number(plan.nest || config.defaultNest || 1),
      egg: Number(plan.egg || config.defaultEgg || 1),
      docker_image: plan.docker_image || config.defaultDockerImage,
      startup: plan.startup || '',
      environment: plan.environment || {}
    };
  }

  app.get('/api/health', (req, res) => {
    res.json({ ok: true });
  });

  // =========================
  // Auth
  // =========================

  app.post('/api/auth/register/request', async (req, res) => {
    try {
      const { discordId, email, password } = req.body;

      if (!discordId || !email || !password) {
        return res.status(400).json({ ok: false, message: 'البيانات ناقصة' });
      }

      const exists = await WebUser.findOne({
        $or: [
          { discordId: String(discordId) },
          { email: String(email).toLowerCase() }
        ]
      });

      if (exists) {
        return res.status(400).json({ ok: false, message: 'الحساب موجود مسبقًا' });
      }

      const hashedPassword = await bcrypt.hash(String(password), 10);

      await createVerificationCode(String(discordId), 'register', {
        discordId: String(discordId),
        email: String(email).toLowerCase(),
        password: hashedPassword
      });

      return res.json({ ok: true, message: 'تم إرسال كود التحقق على الخاص' });
    } catch (error) {
      if (error.code === 'DM_CLOSED') {
        return res.status(400).json({ ok: false, message: error.message });
      }
      console.error('[register/request]', error.message);
      return res.status(500).json({ ok: false, message: 'Server error' });
    }
  });

  app.post('/api/auth/register/verify', async (req, res) => {
    try {
      const { discordId, code } = req.body;

      const verify = await VerificationCode.findOne({
        discordId: String(discordId),
        type: 'register',
        code: String(code),
        expiresAt: { $gt: new Date() }
      });

      if (!verify) {
        return res.status(400).json({ ok: false, message: 'الكود غير صحيح أو منتهي' });
      }

      const payload = verify.payload || {};

      const webUser = await ensureWebUser({
        discordId: payload.discordId,
        email: payload.email,
        password: payload.password
      });

      if (isOwnerDiscordId(webUser.discordId) && !webUser.adminRoles.includes('full')) {
        webUser.adminRoles.push('full');
      }

      webUser.sessionToken = makeToken();
      await webUser.save();

      await VerificationCode.deleteMany({
        discordId: String(discordId),
        type: 'register'
      });

      return res.json({
        ok: true,
        discordId: webUser.discordId,
        sessionToken: webUser.sessionToken
      });
    } catch (error) {
      console.error('[register/verify]', error.message);
      return res.status(500).json({ ok: false, message: 'Server error' });
    }
  });

  app.post('/api/auth/login', async (req, res) => {
    try {
      const { login, password } = req.body;

      const webUser = await WebUser.findOne({
        $or: [
          { discordId: String(login) },
          { email: String(login).toLowerCase() }
        ]
      });

      if (!webUser) {
        return res.status(400).json({ ok: false, message: 'الحساب غير موجود' });
      }

      const match = await bcrypt.compare(String(password), webUser.password);
      if (!match) {
        return res.status(400).json({ ok: false, message: 'كلمة المرور غير صحيحة' });
      }

      if (isOwnerDiscordId(webUser.discordId) && !webUser.adminRoles.includes('full')) {
        webUser.adminRoles.push('full');
      }

      webUser.sessionToken = makeToken();
      await webUser.save();

      return res.json({
        ok: true,
        discordId: webUser.discordId,
        sessionToken: webUser.sessionToken
      });
    } catch (error) {
      console.error('[login]', error.message);
      return res.status(500).json({ ok: false, message: 'Server error' });
    }
  });

  app.post('/api/auth/forgot/request', async (req, res) => {
    try {
      const { discordId, email } = req.body;

      const query = { discordId: String(discordId) };
      if (email) query.email = String(email).toLowerCase();

      const webUser = await WebUser.findOne(query);
      if (!webUser) {
        return res.status(400).json({ ok: false, message: 'الحساب غير موجود' });
      }

      await createVerificationCode(String(discordId), 'forgot', {
        discordId: String(discordId)
      });

      return res.json({ ok: true, message: 'تم إرسال كود الاستعادة على الخاص' });
    } catch (error) {
      if (error.code === 'DM_CLOSED') {
        return res.status(400).json({ ok: false, message: error.message });
      }
      console.error('[forgot/request]', error.message);
      return res.status(500).json({ ok: false, message: 'Server error' });
    }
  });

  app.post('/api/auth/forgot/verify', async (req, res) => {
    try {
      const { discordId, code, newEmail, newPassword } = req.body;

      const verify = await VerificationCode.findOne({
        discordId: String(discordId),
        type: 'forgot',
        code: String(code),
        expiresAt: { $gt: new Date() }
      });

      if (!verify) {
        return res.status(400).json({ ok: false, message: 'الكود غير صحيح أو منتهي' });
      }

      const user = await WebUser.findOne({ discordId: String(discordId) });
      if (!user) {
        return res.status(404).json({ ok: false, message: 'الحساب غير موجود' });
      }

      if (newEmail) user.email = String(newEmail).toLowerCase();
      if (newPassword) user.password = await bcrypt.hash(String(newPassword), 10);

      if (isOwnerDiscordId(user.discordId) && !user.adminRoles.includes('full')) {
        user.adminRoles.push('full');
      }

      user.sessionToken = makeToken();
      await user.save();

      await VerificationCode.deleteMany({
        discordId: String(discordId),
        type: 'forgot'
      });

      return res.json({
        ok: true,
        discordId: user.discordId,
        sessionToken: user.sessionToken
      });
    } catch (error) {
      console.error('[forgot/verify]', error.message);
      return res.status(500).json({ ok: false, message: 'Server error' });
    }
  });

  // =========================
  // User data
  // =========================

  app.get('/api/me', authMiddleware, async (req, res) => {
    try {
      const ownedServers = await ServerModel.find({
        ownerDiscordId: req.webUser.discordId,
        status: { $ne: 'deleted' }
      });

      const sharedServers = await ServerModel.find({
        sharedWith: req.webUser.discordId,
        status: { $ne: 'deleted' }
      });

      if (isOwnerDiscordId(req.webUser.discordId) && !req.webUser.adminRoles.includes('full')) {
        req.webUser.adminRoles.push('full');
        await req.webUser.save();
      }

      return res.json({
        ok: true,
        user: {
          discordId: req.webUser.discordId,
          email: req.webUser.email,
          coins: req.webUser.coins,
          pteroUserId: req.webUser.pteroUserId,
          isAdmin: isAdminUser(req.webUser),
          adminRoles: req.webUser.adminRoles || []
        },
        counts: {
          ownedServers: ownedServers.length,
          sharedServers: sharedServers.length,
          totalServers: ownedServers.length + sharedServers.length
        }
      });
    } catch (error) {
      console.error('[me]', error.message);
      return res.status(500).json({ ok: false, message: 'Server error' });
    }
  });

  app.post('/api/topup/preview', authMiddleware, async (req, res) => {
    try {
      const { coins } = req.body;
      const requestedCoins = Number(coins || 0);

      if (!requestedCoins || requestedCoins <= 0) {
        return res.status(400).json({ ok: false, message: 'عدد الكوينز غير صحيح' });
      }

      const requiredCredit = calculateCreditWithTax(requestedCoins);
      const command = `#credit ${config.bankId} ${requiredCredit}`;

      return res.json({
        ok: true,
        requestedCoins,
        requiredCredit,
        command,
        note: `لتحصل على ${requestedCoins} كوينز، حوّل ${requiredCredit} كردت بسبب الضريبة.`
      });
    } catch (error) {
      console.error('[topup/preview]', error.message);
      return res.status(500).json({ ok: false, message: 'Server error' });
    }
  });

  // =========================
  // Plans / hosting
  // =========================

  app.get('/api/plans', authMiddleware, async (req, res) => {
    try {
      return res.json({ ok: true, plans: getPlans() });
    } catch (error) {
      console.error('[plans]', error.message);
      return res.status(500).json({ ok: false, message: 'Server error' });
    }
  });

  app.get('/api/servers', authMiddleware, async (req, res) => {
    try {
      const ownedServers = await ServerModel.find({
        ownerDiscordId: req.webUser.discordId,
        status: { $ne: 'deleted' }
      }).sort({ createdAt: -1 });

      const sharedServers = await ServerModel.find({
        sharedWith: req.webUser.discordId,
        status: { $ne: 'deleted' }
      }).sort({ createdAt: -1 });

      const mapServer = (srv, isShared) => ({
        id: srv._id,
        ownerDiscordId: srv.ownerDiscordId,
        serverName: srv.serverName,
        planName: srv.planName,
        cpu: srv.cpu,
        memory: srv.memory,
        disk: srv.disk,
        expiresAt: srv.expiresAt,
        renewGraceUntil: srv.renewGraceUntil,
        status: srv.status,
        remainingText:
          srv.status === 'grace'
            ? `مهلة التجديد: ${msToReadable(new Date(srv.renewGraceUntil).getTime() - Date.now())}`
            : msToReadable(new Date(srv.expiresAt).getTime() - Date.now()),
        panelUrl: buildPanelServerUrl(config, srv.pteroIdentifier),
        isShared
      });

      return res.json({
        ok: true,
        ownedServers: ownedServers.map(s => mapServer(s, false)),
        sharedServers: sharedServers.map(s => mapServer(s, true))
      });
    } catch (error) {
      console.error('[servers]', error.message);
      return res.status(500).json({ ok: false, message: 'Server error' });
    }
  });

  app.post('/api/purchase/preview', authMiddleware, async (req, res) => {
    try {
      const { planId, durationType, customSpecs } = req.body;
      const plans = getPlans();
      const plan = plans.find(p => String(p.id) === String(planId));

      if (!plan) {
        return res.status(404).json({ ok: false, message: 'الباقة غير موجودة' });
      }

      const sanitized = sanitizeCustomSpecs(plan, customSpecs);
      const finalPrice = calculatePurchasePrice(plan, durationType, sanitized);

      return res.json({
        ok: true,
        plan: {
          id: plan.id,
          name: plan.name,
          baseCpu: Number(plan.cpu),
          baseMemory: Number(plan.memory),
          baseDisk: Number(plan.disk)
        },
        customSpecs: sanitized,
        durationType: durationType === 'month' ? 'month' : 'week',
        finalPrice,
        userCoins: Number(req.webUser.coins || 0),
        canBuy: Number(req.webUser.coins || 0) >= finalPrice
      });
    } catch (error) {
      console.error('[purchase/preview]', error.message);
      return res.status(500).json({ ok: false, message: 'Server error' });
    }
  });

  app.post('/api/purchase/server', authMiddleware, async (req, res) => {
    try {
      const { planId, serverName, durationType, customSpecs } = req.body;

      const plans = getPlans();
      const plan = plans.find(p => String(p.id) === String(planId));
      if (!plan) {
        return res.status(404).json({ ok: false, message: 'الباقة غير موجودة' });
      }

      if (!serverName || String(serverName).trim().length < 3) {
        return res.status(400).json({ ok: false, message: 'اسم السيرفر غير صحيح' });
      }

      const durationDays = durationType === 'month' ? 30 : 7;
      const sanitized = sanitizeCustomSpecs(plan, customSpecs);
      const finalPrice = calculatePurchasePrice(plan, durationType, sanitized);

      if (req.webUser.coins < finalPrice) {
        return res.status(400).json({ ok: false, message: 'رصيد الكوينز غير كافٍ' });
      }

      const finalPlan = {
        ...plan,
        cpu: sanitized.cpu,
        memory: sanitized.memory,
        disk: sanitized.disk,
        priceCoins: finalPrice
      };

      req.webUser.coins -= finalPrice;
      await req.webUser.save();

      const serverDoc = await pteroCreateServer(
        req.webUser.discordId,
        finalPlan,
        String(serverName).trim(),
        durationDays
      );

      await PurchaseItem.create({
        buyerDiscordId: req.webUser.discordId,
        buyerEmail: req.webUser.email,
        itemType: 'server',
        productTitle: serverDoc.serverName,
        category: 'hosting',
        priceCoins: finalPrice,
        content: '',
        fileName: '',
        fileUrl: '',
        metadata: {
          serverId: String(serverDoc._id),
          planName: serverDoc.planName
        }
      });

      return res.json({
        ok: true,
        message: 'تم شراء السيرفر وإنشاؤه بنجاح',
        server: {
          id: serverDoc._id,
          serverName: serverDoc.serverName,
          planName: serverDoc.planName
        }
      });
    } catch (error) {
      console.error('[purchase/server]', error.response?.data || error.message);
      return res.status(500).json({ ok: false, message: 'تعذر إنشاء السيرفر' });
    }
  });

  app.post('/api/server/renew', authMiddleware, async (req, res) => {
    try {
      const { serverId, durationType, customDays } = req.body;
      const serverDoc = await ServerModel.findById(serverId);

      if (!serverDoc || serverDoc.status === 'deleted') {
        return res.status(404).json({ ok: false, message: 'السيرفر غير موجود' });
      }

      if (String(serverDoc.ownerDiscordId) !== String(req.webUser.discordId)) {
        return res.status(403).json({ ok: false, message: 'غير مسموح' });
      }

      let addDaysCount = 7;
      let finalPrice = Number(serverDoc.priceCoins || 0);

      if (Number(customDays) > 0) {
        addDaysCount = Number(customDays);
        const dailyPrice = Math.ceil(Number(serverDoc.priceCoins || 0) / 7);
        finalPrice = dailyPrice * addDaysCount;
      } else {
        addDaysCount = durationType === 'month' ? 30 : 7;
        finalPrice =
          durationType === 'month'
            ? Math.ceil(Number(serverDoc.priceCoins || 0) * Number(config.website.monthMultiplier || 4))
            : Math.ceil(Number(serverDoc.priceCoins || 0) * Number(config.website.weekMultiplier || 1));
      }

      if (req.webUser.coins < finalPrice) {
        return res.status(400).json({ ok: false, message: 'رصيد الكوينز غير كافٍ' });
      }

      req.webUser.coins -= finalPrice;
      await req.webUser.save();

      const baseDate =
        serverDoc.status === 'grace'
          ? new Date()
          : new Date(serverDoc.expiresAt) > new Date()
            ? new Date(serverDoc.expiresAt)
            : new Date();

      serverDoc.expiresAt = addDays(baseDate, addDaysCount);
      serverDoc.renewGraceUntil = addDays(serverDoc.expiresAt, 3);
      serverDoc.status = 'active';
      serverDoc.lastReminderAt = null;
      await serverDoc.save();

      return res.json({ ok: true, message: 'تم تجديد السيرفر بنجاح' });
    } catch (error) {
      console.error('[server/renew]', error.message);
      return res.status(500).json({ ok: false, message: 'Server error' });
    }
  });

  app.post('/api/server/rename', authMiddleware, async (req, res) => {
    try {
      const { serverId, newName } = req.body;
      const serverDoc = await ServerModel.findById(serverId);

      if (!serverDoc) {
        return res.status(404).json({ ok: false, message: 'السيرفر غير موجود' });
      }

      if (String(serverDoc.ownerDiscordId) !== String(req.webUser.discordId)) {
        return res.status(403).json({ ok: false, message: 'غير مسموح' });
      }

      await pteroRenameServer(config, serverDoc, newName);
      serverDoc.serverName = newName;
      await serverDoc.save();

      return res.json({ ok: true, message: 'تم تغيير اسم السيرفر' });
    } catch (error) {
      console.error('[server/rename]', error.response?.data || error.message);
      return res.status(500).json({ ok: false, message: 'تعذر تغيير الاسم' });
    }
  });

  app.post('/api/server/share/add', authMiddleware, async (req, res) => {
    try {
      const { serverId, targetDiscordId } = req.body;
      const serverDoc = await ServerModel.findById(serverId);

      if (!serverDoc) {
        return res.status(404).json({ ok: false, message: 'السيرفر غير موجود' });
      }

      if (String(serverDoc.ownerDiscordId) !== String(req.webUser.discordId)) {
        return res.status(403).json({ ok: false, message: 'غير مسموح' });
      }

      if (!serverDoc.sharedWith.includes(String(targetDiscordId))) {
        serverDoc.sharedWith.push(String(targetDiscordId));
        await serverDoc.save();
      }

      return res.json({ ok: true, message: 'تمت إضافة الشخص إلى السيرفر' });
    } catch (error) {
      console.error('[server/share/add]', error.message);
      return res.status(500).json({ ok: false, message: 'Server error' });
    }
  });

  app.post('/api/server/share/remove', authMiddleware, async (req, res) => {
    try {
      const { serverId, targetDiscordId } = req.body;
      const serverDoc = await ServerModel.findById(serverId);

      if (!serverDoc) {
        return res.status(404).json({ ok: false, message: 'السيرفر غير موجود' });
      }

      if (String(serverDoc.ownerDiscordId) !== String(req.webUser.discordId)) {
        return res.status(403).json({ ok: false, message: 'غير مسموح' });
      }

      serverDoc.sharedWith = serverDoc.sharedWith.filter(id => String(id) !== String(targetDiscordId));
      await serverDoc.save();

      return res.json({ ok: true, message: 'تمت إزالة الشخص من السيرفر' });
    } catch (error) {
      console.error('[server/share/remove]', error.message);
      return res.status(500).json({ ok: false, message: 'Server error' });
    }
  });

  app.post('/api/server/upgrade', authMiddleware, async (req, res) => {
    try {
      const { serverId, upgradeType, value } = req.body;
      const serverDoc = await ServerModel.findById(serverId);

      if (!serverDoc) {
        return res.status(404).json({ ok: false, message: 'السيرفر غير موجود' });
      }

      if (String(serverDoc.ownerDiscordId) !== String(req.webUser.discordId)) {
        return res.status(403).json({ ok: false, message: 'غير مسموح' });
      }

      const pricing = config.website?.upgradePricing || {};
      let cost = 0;

      if (upgradeType === 'cpu') {
        cost = Number(pricing.cpuPerUnit || 0) * Number(value);
        serverDoc.cpu += Number(value);
      } else if (upgradeType === 'memory') {
        cost = Number(pricing.memoryPerUnit || 0) * Number(value);
        serverDoc.memory += Number(value);
      } else if (upgradeType === 'disk') {
        cost = Number(pricing.diskPerUnit || 0) * Number(value);
        serverDoc.disk += Number(value);
      } else {
        return res.status(400).json({ ok: false, message: 'نوع الترقية غير صحيح' });
      }

      if (req.webUser.coins < cost) {
        return res.status(400).json({ ok: false, message: 'رصيد الكوينز غير كافٍ' });
      }

      req.webUser.coins -= cost;
      await req.webUser.save();

      await pteroReinstallBuild(config, serverDoc);
      await serverDoc.save();

      return res.json({ ok: true, message: 'تمت الترقية بنجاح' });
    } catch (error) {
      console.error('[server/upgrade]', error.response?.data || error.message);
      return res.status(500).json({ ok: false, message: 'تعذر تنفيذ الترقية' });
    }
  });

  // =========================
  // Market
  // =========================

  app.get('/api/products/:category', authMiddleware, async (req, res) => {
    try {
      const category = String(req.params.category);
      const allowed = ['projects', 'codes', 'tools', 'vps'];

      if (!allowed.includes(category)) {
        return res.status(400).json({ ok: false, message: 'تصنيف غير صحيح' });
      }

      const items = await Product.find({ category, isActive: true }).sort({ createdAt: -1 });
      return res.json({ ok: true, items });
    } catch (error) {
      console.error('[products/category]', error.message);
      return res.status(500).json({ ok: false, message: 'Server error' });
    }
  });

  app.get('/api/purchases', authMiddleware, async (req, res) => {
    try {
      const items = await PurchaseItem.find({
        buyerDiscordId: req.webUser.discordId
      }).sort({ createdAt: -1 });

      return res.json({ ok: true, items });
    } catch (error) {
      console.error('[purchases]', error.message);
      return res.status(500).json({ ok: false, message: 'Server error' });
    }
  });

  app.post('/api/market/purchase', authMiddleware, async (req, res) => {
    try {
      const { productId } = req.body;
      const product = await Product.findById(productId);

      if (!product || !product.isActive) {
        return res.status(404).json({ ok: false, message: 'المنتج غير موجود' });
      }

      if (req.webUser.coins < Number(product.priceCoins || 0)) {
        return res.status(400).json({ ok: false, message: 'رصيد الكوينز غير كافٍ' });
      }

      req.webUser.coins -= Number(product.priceCoins || 0);
      await req.webUser.save();

      const purchase = await PurchaseItem.create({
        buyerDiscordId: req.webUser.discordId,
        buyerEmail: req.webUser.email,
        itemType: 'product',
        productId: product._id,
        productTitle: product.title,
        category: product.category,
        priceCoins: product.priceCoins,
        content: product.content || '',
        fileName: product.fileName || '',
        fileUrl: product.fileUrl || '',
        metadata: product.metadata || {}
      });

      return res.json({
        ok: true,
        message: 'تم شراء المنتج بنجاح',
        purchase
      });
    } catch (error) {
      console.error('[market/purchase]', error.message);
      return res.status(500).json({ ok: false, message: 'Server error' });
    }
  });

  // =========================
  // Admin panel
  // =========================

  app.get('/api/admin/overview', authMiddleware, adminMiddleware, async (req, res) => {
    try {
      const totalUsers = await WebUser.countDocuments();
      const totalServers = await ServerModel.countDocuments({ status: { $ne: 'deleted' } });
      const totalProducts = await Product.countDocuments();
      const totalPurchases = await PurchaseItem.countDocuments();

      const admins = await WebUser.find({
        $or: [
          { discordId: String(config.ownerDiscordId) },
          { adminRoles: 'full' }
        ]
      }).select('discordId email adminRoles');

      return res.json({
        ok: true,
        stats: {
          totalUsers,
          totalServers,
          totalProducts,
          totalPurchases
        },
        admins
      });
    } catch (error) {
      console.error('[admin/overview]', error.message);
      return res.status(500).json({ ok: false, message: 'Server error' });
    }
  });

  app.post('/api/admin/admins/add', authMiddleware, adminMiddleware, async (req, res) => {
    try {
      const { discordId } = req.body;
      if (!discordId) {
        return res.status(400).json({ ok: false, message: 'اكتب Discord ID' });
      }

      const user = await WebUser.findOne({ discordId: String(discordId) });
      if (!user) {
        return res.status(404).json({ ok: false, message: 'المستخدم غير موجود' });
      }

      if (!user.adminRoles.includes('full')) {
        user.adminRoles.push('full');
        await user.save();
      }

      await writeAdminLog(req.webUser.discordId, 'admin_add', user.discordId, {});
      return res.json({ ok: true, message: 'تمت إضافة الأدمن' });
    } catch (error) {
      console.error('[admin/admins/add]', error.message);
      return res.status(500).json({ ok: false, message: 'Server error' });
    }
  });

  app.post('/api/admin/admins/remove', authMiddleware, adminMiddleware, async (req, res) => {
    try {
      const { discordId } = req.body;
      if (!discordId) {
        return res.status(400).json({ ok: false, message: 'اكتب Discord ID' });
      }

      if (isOwnerDiscordId(discordId)) {
        return res.status(400).json({ ok: false, message: 'لا يمكن إزالة الأدمن الأساسي' });
      }

      const user = await WebUser.findOne({ discordId: String(discordId) });
      if (!user) {
        return res.status(404).json({ ok: false, message: 'المستخدم غير موجود' });
      }

      user.adminRoles = (user.adminRoles || []).filter(role => role !== 'full');
      await user.save();

      await writeAdminLog(req.webUser.discordId, 'admin_remove', user.discordId, {});
      return res.json({ ok: true, message: 'تمت إزالة الأدمن' });
    } catch (error) {
      console.error('[admin/admins/remove]', error.message);
      return res.status(500).json({ ok: false, message: 'Server error' });
    }
  });

  app.post('/api/admin/coins/add', authMiddleware, adminMiddleware, async (req, res) => {
    try {
      const { discordId, email, amount } = req.body;
      const numericAmount = Number(amount || 0);

      if (!numericAmount) {
        return res.status(400).json({ ok: false, message: 'القيمة غير صحيحة' });
      }

      const query = discordId
        ? { discordId: String(discordId) }
        : { email: String(email || '').toLowerCase() };

      const user = await WebUser.findOne(query);
      if (!user) {
        return res.status(404).json({ ok: false, message: 'المستخدم غير موجود' });
      }

      user.coins += numericAmount;
      await user.save();

      await writeAdminLog(req.webUser.discordId, 'coins_add', user.discordId, { amount: numericAmount });
      return res.json({ ok: true, message: 'تمت إضافة الكوينز', userCoins: user.coins });
    } catch (error) {
      console.error('[admin/coins/add]', error.message);
      return res.status(500).json({ ok: false, message: 'Server error' });
    }
  });

  app.get('/api/admin/settings', authMiddleware, adminMiddleware, async (req, res) => {
    try {
      return res.json({
        ok: true,
        website: config.website,
        ownerDiscordId: config.ownerDiscordId,
        bankId: config.bankId,
        coinCreditMultiplier: Number(config.website?.coinCreditMultiplier || 1),
        creditTaxMultiplier: Number(config.website?.creditTaxMultiplier || 1)
      });
    } catch (error) {
      console.error('[admin/settings/get]', error.message);
      return res.status(500).json({ ok: false, message: 'Server error' });
    }
  });

  app.post('/api/admin/settings', authMiddleware, adminMiddleware, async (req, res) => {
    try {
      const {
        bankId,
        coinCreditMultiplier,
        creditTaxMultiplier,
        weekMultiplier,
        monthMultiplier,
        cpuPerUnit,
        memoryPerUnit,
        diskPerUnit
      } = req.body;

      const rawConfig = JSON.parse(fs.readFileSync(getConfigPath(), 'utf8'));

      if (!rawConfig.website) rawConfig.website = {};
      if (!rawConfig.website.upgradePricing) rawConfig.website.upgradePricing = {};

      if (bankId !== undefined) {
        rawConfig.bankId = String(bankId);
        config.bankId = String(bankId);
      }

      if (coinCreditMultiplier !== undefined) {
        rawConfig.website.coinCreditMultiplier = Number(coinCreditMultiplier);
        config.website.coinCreditMultiplier = Number(coinCreditMultiplier);
      }

      if (creditTaxMultiplier !== undefined) {
        rawConfig.website.creditTaxMultiplier = Number(creditTaxMultiplier);
        config.website.creditTaxMultiplier = Number(creditTaxMultiplier);
      }

      if (weekMultiplier !== undefined) {
        rawConfig.website.weekMultiplier = Number(weekMultiplier);
        config.website.weekMultiplier = Number(weekMultiplier);
      }

      if (monthMultiplier !== undefined) {
        rawConfig.website.monthMultiplier = Number(monthMultiplier);
        config.website.monthMultiplier = Number(monthMultiplier);
      }

      if (cpuPerUnit !== undefined) {
        rawConfig.website.upgradePricing.cpuPerUnit = Number(cpuPerUnit);
        config.website.upgradePricing.cpuPerUnit = Number(cpuPerUnit);
      }

      if (memoryPerUnit !== undefined) {
        rawConfig.website.upgradePricing.memoryPerUnit = Number(memoryPerUnit);
        config.website.upgradePricing.memoryPerUnit = Number(memoryPerUnit);
      }

      if (diskPerUnit !== undefined) {
        rawConfig.website.upgradePricing.diskPerUnit = Number(diskPerUnit);
        config.website.upgradePricing.diskPerUnit = Number(diskPerUnit);
      }

      saveConfigFile(rawConfig);
      await writeAdminLog(req.webUser.discordId, 'settings_update', '', req.body);

      return res.json({ ok: true, message: 'تم تحديث الإعدادات' });
    } catch (error) {
      console.error('[admin/settings/post]', error.message);
      return res.status(500).json({ ok: false, message: 'Server error' });
    }
  });

  app.get('/api/admin/products', authMiddleware, adminMiddleware, async (req, res) => {
    try {
      const items = await Product.find({}).sort({ createdAt: -1 });
      return res.json({ ok: true, items });
    } catch (error) {
      console.error('[admin/products/get]', error.message);
      return res.status(500).json({ ok: false, message: 'Server error' });
    }
  });

  app.post('/api/admin/products/upload', authMiddleware, adminMiddleware, upload.single('file'), async (req, res) => {
    try {
      if (!req.file) {
        return res.status(400).json({ ok: false, message: 'لا يوجد ملف مرفوع' });
      }

      const fileUrl = `/uploads/${req.file.filename}`;
      return res.json({
        ok: true,
        message: 'تم رفع الملف',
        file: {
          fileName: req.file.originalname,
          storedName: req.file.filename,
          fileUrl
        }
      });
    } catch (error) {
      console.error('[admin/products/upload]', error.message);
      return res.status(500).json({ ok: false, message: 'تعذر رفع الملف' });
    }
  });

  app.post('/api/admin/products', authMiddleware, adminMiddleware, async (req, res) => {
    try {
      const {
        title,
        category,
        description,
        priceCoins,
        content,
        fileName,
        fileUrl,
        metadata,
        isActive
      } = req.body;

      const item = await Product.create({
        title: String(title),
        category: String(category),
        description: String(description || ''),
        priceCoins: Number(priceCoins || 0),
        content: String(content || ''),
        fileName: String(fileName || ''),
        fileUrl: String(fileUrl || ''),
        metadata: metadata || {},
        isActive: typeof isActive === 'boolean' ? isActive : true
      });

      await writeAdminLog(req.webUser.discordId, 'product_create', '', { productId: String(item._id) });
      return res.json({ ok: true, message: 'تم إنشاء المنتج', item });
    } catch (error) {
      console.error('[admin/products/post]', error.message);
      return res.status(500).json({ ok: false, message: 'Server error' });
    }
  });

  app.put('/api/admin/products/:id', authMiddleware, adminMiddleware, async (req, res) => {
    try {
      const { id } = req.params;
      const update = { ...req.body };

      if (update.priceCoins !== undefined) update.priceCoins = Number(update.priceCoins || 0);
      const item = await Product.findByIdAndUpdate(id, update, { new: true });

      if (!item) {
        return res.status(404).json({ ok: false, message: 'المنتج غير موجود' });
      }

      await writeAdminLog(req.webUser.discordId, 'product_update', '', { productId: id });
      return res.json({ ok: true, message: 'تم تعديل المنتج', item });
    } catch (error) {
      console.error('[admin/products/put]', error.message);
      return res.status(500).json({ ok: false, message: 'Server error' });
    }
  });

  app.delete('/api/admin/products/:id', authMiddleware, adminMiddleware, async (req, res) => {
    try {
      const item = await Product.findByIdAndDelete(req.params.id);
      if (!item) {
        return res.status(404).json({ ok: false, message: 'المنتج غير موجود' });
      }

      await writeAdminLog(req.webUser.discordId, 'product_delete', '', { productId: req.params.id });
      return res.json({ ok: true, message: 'تم حذف المنتج' });
    } catch (error) {
      console.error('[admin/products/delete]', error.message);
      return res.status(500).json({ ok: false, message: 'Server error' });
    }
  });

  app.get('/api/admin/plans', authMiddleware, adminMiddleware, async (req, res) => {
    try {
      return res.json({ ok: true, items: getPlans() });
    } catch (error) {
      console.error('[admin/plans/get]', error.message);
      return res.status(500).json({ ok: false, message: 'Server error' });
    }
  });

  app.post('/api/admin/plans', authMiddleware, adminMiddleware, async (req, res) => {
    try {
      const plans = getPlans();
      const newPlan = normalizePlan({
        ...req.body,
        id: req.body.id || `plan_${Date.now()}`
      });

      plans.push(newPlan);
      savePlans(plans);

      await writeAdminLog(req.webUser.discordId, 'plan_create', '', { planId: newPlan.id });
      return res.json({ ok: true, message: 'تمت إضافة الباقة', item: newPlan });
    } catch (error) {
      console.error('[admin/plans/post]', error.message);
      return res.status(500).json({ ok: false, message: 'Server error' });
    }
  });

  app.put('/api/admin/plans/:id', authMiddleware, adminMiddleware, async (req, res) => {
    try {
      const plans = getPlans();
      const index = plans.findIndex(p => String(p.id) === String(req.params.id));

      if (index === -1) {
        return res.status(404).json({ ok: false, message: 'الباقة غير موجودة' });
      }

      plans[index] = normalizePlan({ ...plans[index], ...req.body, id: plans[index].id });
      savePlans(plans);

      await writeAdminLog(req.webUser.discordId, 'plan_update', '', { planId: req.params.id });
      return res.json({ ok: true, message: 'تم تعديل الباقة', item: plans[index] });
    } catch (error) {
      console.error('[admin/plans/put]', error.message);
      return res.status(500).json({ ok: false, message: 'Server error' });
    }
  });

  app.delete('/api/admin/plans/:id', authMiddleware, adminMiddleware, async (req, res) => {
    try {
      const plans = getPlans();
      const nextPlans = plans.filter(p => String(p.id) !== String(req.params.id));
      savePlans(nextPlans);

      await writeAdminLog(req.webUser.discordId, 'plan_delete', '', { planId: req.params.id });
      return res.json({ ok: true, message: 'تم حذف الباقة' });
    } catch (error) {
      console.error('[admin/plans/delete]', error.message);
      return res.status(500).json({ ok: false, message: 'Server error' });
    }
  });

  app.post('/api/admin/give/product', authMiddleware, adminMiddleware, async (req, res) => {
    try {
      const { productId, targetDiscordId } = req.body;

      const product = await Product.findById(productId);
      if (!product) {
        return res.status(404).json({ ok: false, message: 'المنتج غير موجود' });
      }

      const user = await WebUser.findOne({ discordId: String(targetDiscordId) });
      if (!user) {
        return res.status(404).json({ ok: false, message: 'المستخدم غير موجود' });
      }

      await PurchaseItem.create({
        buyerDiscordId: user.discordId,
        buyerEmail: user.email,
        itemType: 'gift',
        productId: product._id,
        productTitle: product.title,
        category: product.category,
        priceCoins: 0,
        content: product.content || '',
        fileName: product.fileName || '',
        fileUrl: product.fileUrl || '',
        metadata: product.metadata || {}
      });

      await writeAdminLog(req.webUser.discordId, 'give_product', user.discordId, {
        productId: String(product._id)
      });

      return res.json({ ok: true, message: 'تم إعطاء المنتج للمستخدم' });
    } catch (error) {
      console.error('[admin/give/product]', error.message);
      return res.status(500).json({ ok: false, message: 'Server error' });
    }
  });

  app.post('/api/admin/give/server', authMiddleware, adminMiddleware, async (req, res) => {
    try {
      const { targetDiscordId, planId, serverName, durationDays, customSpecs } = req.body;
      const user = await WebUser.findOne({ discordId: String(targetDiscordId) });

      if (!user) {
        return res.status(404).json({ ok: false, message: 'المستخدم غير موجود' });
      }

      const plans = getPlans();
      const plan = plans.find(p => String(p.id) === String(planId));
      if (!plan) {
        return res.status(404).json({ ok: false, message: 'الباقة غير موجودة' });
      }

      const sanitized = sanitizeCustomSpecs(plan, customSpecs || {});
      const finalPlan = {
        ...plan,
        cpu: sanitized.cpu,
        memory: sanitized.memory,
        disk: sanitized.disk,
        priceCoins: 0
      };

      const serverDoc = await pteroCreateServer(
        user.discordId,
        finalPlan,
        String(serverName || 'Gift Server'),
        Number(durationDays || 7)
      );

      await PurchaseItem.create({
        buyerDiscordId: user.discordId,
        buyerEmail: user.email,
        itemType: 'gift',
        productTitle: serverDoc.serverName,
        category: 'hosting',
        priceCoins: 0,
        content: '',
        fileName: '',
        fileUrl: '',
        metadata: {
          serverId: String(serverDoc._id),
          planName: serverDoc.planName
        }
      });

      await writeAdminLog(req.webUser.discordId, 'give_server', user.discordId, {
        planId,
        serverName
      });

      return res.json({ ok: true, message: 'تم إعطاء الاستضافة للمستخدم' });
    } catch (error) {
      console.error('[admin/give/server]', error.response?.data || error.message);
      return res.status(500).json({ ok: false, message: 'تعذر إنشاء السيرفر' });
    }
  });


  app.get('/api/admin/servers', authMiddleware, adminMiddleware, async (req, res) => {
    try {
      const servers = await ServerModel.find({
        status: { $ne: 'deleted' }
      }).sort({ createdAt: -1 });

      const items = servers.map(srv => ({
        id: srv._id,
        ownerDiscordId: srv.ownerDiscordId,
        serverName: srv.serverName,
        planName: srv.planName,
        cpu: srv.cpu,
        memory: srv.memory,
        disk: srv.disk,
        expiresAt: srv.expiresAt,
        renewGraceUntil: srv.renewGraceUntil,
        status: srv.status,
        panelUrl: buildPanelServerUrl(config, srv.pteroIdentifier),
        isShared: false
      }));

      return res.json({ ok: true, items });
    } catch (error) {
      console.error('[admin/servers/get]', error.message);
      return res.status(500).json({ ok: false, message: 'Server error' });
    }
  });

  app.post('/api/admin/servers/:id/delete', authMiddleware, adminMiddleware, async (req, res) => {
    try {
      const serverDoc = await ServerModel.findById(req.params.id);
      if (!serverDoc) {
        return res.status(404).json({ ok: false, message: 'السيرفر غير موجود' });
      }

      await pteroDeleteServer(config, serverDoc);
      serverDoc.status = 'deleted';
      await serverDoc.save();

      await writeAdminLog(req.webUser.discordId, 'admin_server_delete', serverDoc.ownerDiscordId, {
        serverId: String(serverDoc._id)
      });

      return res.json({ ok: true, message: 'تم حذف السيرفر' });
    } catch (error) {
      console.error('[admin/servers/delete]', error.response?.data || error.message);
      return res.status(500).json({ ok: false, message: 'تعذر حذف السيرفر' });
    }
  });

  app.post('/api/admin/servers/:id/suspend', authMiddleware, adminMiddleware, async (req, res) => {
    try {
      const serverDoc = await ServerModel.findById(req.params.id);
      if (!serverDoc) {
        return res.status(404).json({ ok: false, message: 'السيرفر غير موجود' });
      }

      await pteroSuspendServer(config, serverDoc);
      serverDoc.status = 'grace';
      serverDoc.suspendedAt = new Date();
      await serverDoc.save();

      await writeAdminLog(req.webUser.discordId, 'admin_server_suspend', serverDoc.ownerDiscordId, {
        serverId: String(serverDoc._id)
      });

      return res.json({ ok: true, message: 'تم إيقاف السيرفر' });
    } catch (error) {
      console.error('[admin/servers/suspend]', error.response?.data || error.message);
      return res.status(500).json({ ok: false, message: 'تعذر إيقاف السيرفر' });
    }
  });

  app.post('/api/admin/servers/:id/unsuspend', authMiddleware, adminMiddleware, async (req, res) => {
    try {
      const serverDoc = await ServerModel.findById(req.params.id);
      if (!serverDoc) {
        return res.status(404).json({ ok: false, message: 'السيرفر غير موجود' });
      }

      await pteroUnsuspendServer(config, serverDoc);
      serverDoc.status = 'active';
      serverDoc.suspendedAt = null;
      await serverDoc.save();

      await writeAdminLog(req.webUser.discordId, 'admin_server_unsuspend', serverDoc.ownerDiscordId, {
        serverId: String(serverDoc._id)
      });

      return res.json({ ok: true, message: 'تم تفعيل السيرفر' });
    } catch (error) {
      console.error('[admin/servers/unsuspend]', error.response?.data || error.message);
      return res.status(500).json({ ok: false, message: 'تعذر تفعيل السيرفر' });
    }
  });

  app.post('/api/admin/servers/:id/add-days', authMiddleware, adminMiddleware, async (req, res) => {
    try {
      const serverDoc = await ServerModel.findById(req.params.id);
      const days = Number(req.body.days || 0);

      if (!serverDoc) {
        return res.status(404).json({ ok: false, message: 'السيرفر غير موجود' });
      }

      if (!days || days < 1) {
        return res.status(400).json({ ok: false, message: 'عدد الأيام غير صحيح' });
      }

      const baseDate =
        new Date(serverDoc.expiresAt) > new Date()
          ? new Date(serverDoc.expiresAt)
          : new Date();

      serverDoc.expiresAt = addDays(baseDate, days);
      serverDoc.renewGraceUntil = addDays(serverDoc.expiresAt, 3);
      if (serverDoc.status === 'deleted') serverDoc.status = 'active';
      await serverDoc.save();

      await writeAdminLog(req.webUser.discordId, 'admin_server_add_days', serverDoc.ownerDiscordId, {
        serverId: String(serverDoc._id),
        days
      });

      return res.json({ ok: true, message: 'تمت إضافة الأيام للسيرفر' });
    } catch (error) {
      console.error('[admin/servers/add-days]', error.message);
      return res.status(500).json({ ok: false, message: 'تعذر إضافة الأيام' });
    }
  });

  // =========================
  // Account
  // =========================

  app.post('/api/account/change', authMiddleware, async (req, res) => {
    try {
      const { email, password } = req.body;

      if (email) req.webUser.email = String(email).toLowerCase();
      if (password) req.webUser.password = await bcrypt.hash(String(password), 10);

      await req.webUser.save();
      return res.json({ ok: true, message: 'تم تحديث الحساب' });
    } catch (error) {
      console.error('[account/change]', error.message);
      return res.status(500).json({ ok: false, message: 'Server error' });
    }
  });

  app.post('/api/logout', authMiddleware, async (req, res) => {
    try {
      req.webUser.sessionToken = null;
      await req.webUser.save();
      return res.json({ ok: true });
    } catch (error) {
      return res.status(500).json({ ok: false });
    }
  });

  app.use((req, res) => {
    res.sendFile(path.join(__dirname, 'public', 'index.html'));
  });

  const port = Number(config.website?.port || 3000);
  app.listen(port, '0.0.0.0', () => {
    console.log(`[Website] Running on port ${port}`);
  });
};