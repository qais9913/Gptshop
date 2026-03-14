const axios = require('axios');
const WebUser = require('../schema/webUserSchema');
const VerificationCode = require('../schema/verificationCodeSchema');
const ServerModel = require('../schema/serverSchema');

function makeCode(length = 6) {
  const chars = '0123456789';
  let out = '';
  for (let i = 0; i < length; i++) {
    out += chars[Math.floor(Math.random() * chars.length)];
  }
  return out;
}

function now() {
  return new Date();
}

function addDays(date, days) {
  const d = new Date(date);
  d.setDate(d.getDate() + days);
  return d;
}

function addWeeks(date, weeks) {
  return addDays(date, weeks * 7);
}

function msToReadable(ms) {
  if (ms <= 0) return 'منتهي';
  const totalSeconds = Math.floor(ms / 1000);
  const days = Math.floor(totalSeconds / 86400);
  const hours = Math.floor((totalSeconds % 86400) / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  return `${days} يوم - ${hours} ساعة - ${minutes} دقيقة`;
}

function buildPanelServerUrl(config, serverIdentifier) {
  const panelUrl = config?.pterodactyl?.url?.replace(/\/$/, '') || '';
  return `${panelUrl}/server/${serverIdentifier}`;
}

function calculateCreditWithTax(baseAmount, config) {
  const perCoin = Number(config?.website?.coinCreditMultiplier || 1);
  const taxMultiplier = Number(config?.website?.creditTaxMultiplier || 1);
  return Math.ceil(Number(baseAmount || 0) * perCoin * taxMultiplier);
}

async function pteroRequest(config, method, endpoint, data = null) {
  const base = config.pterodactyl.url.replace(/\/$/, '');
  const url = `${base}${endpoint}`;
  const headers = {
    Authorization: `Bearer ${config.pterodactyl.apiKey}`,
    Accept: 'Application/vnd.pterodactyl.v1+json',
    'Content-Type': 'application/json'
  };

  const res = await axios({
    method,
    url,
    data,
    headers
  });

  return res.data;
}

async function pteroFindUserByExternalId(config, externalId) {
  try {
    const data = await pteroRequest(config, 'get', '/api/application/users?per_page=100');
    const users = data.data || [];
    const found = users.find(u => String(u.attributes.external_id) === String(externalId));
    return found ? found.attributes : null;
  } catch (error) {
    console.error('[PTERO find user]', error.response?.data || error.message);
    return null;
  }
}

async function pteroCreateUser(config, { email, username, firstName, lastName, externalId, password }) {
  const existing = await pteroFindUserByExternalId(config, externalId);
  if (existing) return existing;

  const data = await pteroRequest(config, 'post', '/api/application/users', {
    email,
    username,
    first_name: firstName || 'Discord',
    last_name: lastName || 'User',
    external_id: externalId,
    password
  });

  return data.attributes;
}

async function pteroFindEggAndNest(config, plan) {
  return {
    egg: Number(plan.egg || config.defaultEgg || 5),
    nest: Number(plan.nest || config.defaultNest || 1),
    docker_image: plan.docker_image || config.defaultDockerImage || 'ghcr.io/pterodactyl/yolks:nodejs_18'
  };
}

async function pteroCreateServer(config, ownerId, plan, serverName, durationDays) {
  const user = await pteroFindUserByExternalId(config, ownerId);
  if (!user) throw new Error('Pterodactyl user not found');

  const eggInfo = await pteroFindEggAndNest(config, plan);

  const payload = {
    name: serverName,
    user: user.id,
    egg: eggInfo.egg,
    docker_image: eggInfo.docker_image,
    startup: plan.startup || 'npm start',
    environment: plan.environment || {
      USER_UPLOAD: '0',
      AUTO_UPDATE: '0',
      NODE_PACKAGES: '',
      UNNODE_PACKAGES: '',
      MAIN_FILE: 'index.js',
      NODE_ARGS: ''
    },
    limits: {
      memory: Number(plan.memory),
      swap: 0,
      disk: Number(plan.disk),
      io: 500,
      cpu: Number(plan.cpu)
    },
    feature_limits: {
      databases: Number(plan.databases || 1),
      backups: Number(plan.backups || 1),
      allocations: Number(plan.allocations || 1)
    },
    deploy: {
      locations: [Number(plan.location || config.defaultLocation || 1)],
      dedicated_ip: false,
      port_range: []
    },
    external_id: `discord-${ownerId}-${Date.now()}`
  };

  const data = await pteroRequest(config, 'post', '/api/application/servers', payload);
  const attrs = data.attributes;

  const startDate = now();
  const expiresAt = addDays(startDate, durationDays);

  const serverDoc = await ServerModel.create({
    ownerDiscordId: String(ownerId),
    sharedWith: [],
    planId: String(plan._id || plan.id || plan.planId || serverName),
    planName: String(plan.name),
    serverName: String(serverName),
    pteroServerId: attrs.id,
    pteroIdentifier: attrs.identifier,
    pteroUuid: attrs.uuid,
    memory: Number(plan.memory),
    disk: Number(plan.disk),
    cpu: Number(plan.cpu),
    databases: Number(plan.databases || 1),
    backups: Number(plan.backups || 1),
    allocations: Number(plan.allocations || 1),
    priceCoins: Number(plan.priceCoins || 0),
    durationDays: Number(durationDays),
    renewGraceUntil: addDays(expiresAt, 3),
    expiresAt,
    suspendedAt: null,
    status: 'active'
  });

  return serverDoc;
}

async function pteroSuspendServer(config, serverDoc) {
  try {
    await pteroRequest(config, 'post', `/api/application/servers/${serverDoc.pteroServerId}/suspend`);
  } catch (error) {
    console.error('[PTERO suspend]', error.response?.data || error.message);
  }
}

async function pteroUnsuspendServer(config, serverDoc) {
  try {
    await pteroRequest(config, 'post', `/api/application/servers/${serverDoc.pteroServerId}/unsuspend`);
  } catch (error) {
    console.error('[PTERO unsuspend]', error.response?.data || error.message);
  }
}

async function pteroDeleteServer(config, serverDoc) {
  try {
    await pteroRequest(config, 'delete', `/api/application/servers/${serverDoc.pteroServerId}/force`);
  } catch (error) {
    console.error('[PTERO delete]', error.response?.data || error.message);
  }
}

async function pteroReinstallBuild(config, serverDoc) {
  const payload = {
    allocation: Number(serverDoc.allocation || 1),
    memory: Number(serverDoc.memory),
    swap: 0,
    disk: Number(serverDoc.disk),
    io: 500,
    cpu: Number(serverDoc.cpu),
    feature_limits: {
      databases: Number(serverDoc.databases || 1),
      allocations: Number(serverDoc.allocations || 1),
      backups: Number(serverDoc.backups || 1)
    }
  };

  await pteroRequest(config, 'patch', `/api/application/servers/${serverDoc.pteroServerId}/build`, payload);
}

async function pteroRenameServer(config, serverDoc, newName) {
  await pteroRequest(config, 'patch', `/api/application/servers/${serverDoc.pteroServerId}/details`, {
    name: newName
  });
}

async function ensureWebUser(config, { discordId, email, password }) {
  let webUser = await WebUser.findOne({ discordId: String(discordId) });
  if (webUser) return webUser;

  const pteroUser = await pteroCreateUser(config, {
    email,
    username: `u${discordId}`.slice(0, 32),
    firstName: 'Discord',
    lastName: String(discordId).slice(-4),
    externalId: String(discordId),
    password
  });

  webUser = await WebUser.create({
    discordId: String(discordId),
    email,
    password,
    coins: 0,
    pteroUserId: pteroUser.id
  });

  return webUser;
}

async function createVerificationCode(sendDM, discordId, type, payload = {}) {
  const code = makeCode(6);

  await VerificationCode.deleteMany({
    discordId: String(discordId),
    type
  });

  const doc = await VerificationCode.create({
    discordId: String(discordId),
    type,
    code,
    payload,
    expiresAt: new Date(Date.now() + 10 * 60 * 1000)
  });

  const dmSent = await sendDM(
    discordId,
    `كود التحقق الخاص بك هو: ${code}\nينتهي خلال 10 دقائق.`
  );

  if (!dmSent) {
    await VerificationCode.deleteOne({ _id: doc._id });
    const error = new Error('تعذر إرسال الكود على الخاص. افتح الخاص من الديسكورد ثم حاول مرة أخرى.');
    error.code = 'DM_CLOSED';
    throw error;
  }

  return doc;
}

module.exports = {
  makeCode,
  now,
  addDays,
  addWeeks,
  msToReadable,
  buildPanelServerUrl,
  calculateCreditWithTax,
  pteroRequest,
  pteroFindUserByExternalId,
  pteroCreateUser,
  pteroFindEggAndNest,
  pteroCreateServer,
  pteroSuspendServer,
  pteroUnsuspendServer,
  pteroDeleteServer,
  pteroReinstallBuild,
  pteroRenameServer,
  ensureWebUser,
  createVerificationCode
};