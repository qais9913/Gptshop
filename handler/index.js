const { Client, Collection } = require('discord.js');
const { REST } = require('@discordjs/rest');
const { Routes } = require('discord-api-types/v9');
const { readdirSync, existsSync } = require("fs");
const path = require('path');

/**
 * @param {Client} client
 */
module.exports = async (client) => {
    console.log('[Handler] Starting...');
    
    // تهيئة collections للأوامر
    client.commands = new Collection();
    client.slashCommands = new Collection();
    client.aliases = new Collection();
    console.log('[Handler] Collections initialized');

    // تحميل الأوامن العادية (Prefix) - تخطي إذا لم يوجد المجلد
    if (existsSync(`${process.cwd()}/commands`)) {
        console.log('[Commands] Directory exists, but skipping for now');
    } else {
        console.log('[Commands] Directory not found, skipping');
    }

    // تحميل الأحداث (Events) - تخطي إذا لم يوجد المجلد
    if (existsSync(`${process.cwd()}/events`)) {
        console.log('[Events] Directory exists, but skipping for now');
    } else {
        console.log('[Events] Directory not found, skipping');
    }

    console.log('[Handler] Loading slash commands...');

    // تحميل الأوامر المائلة (Slash Commands)
    const slashCommandsDirs = readdirSync(`${process.cwd()}/SlashCommands`);
    const arrayOfSlashCommands = [];

    for (const dir of slashCommandsDirs) {
        const slashCommandsFiles = readdirSync(`${process.cwd()}/SlashCommands/${dir}`)
            .filter(file => file.endsWith(".js"));

        for (const file of slashCommandsFiles) {
            const slashCommand = require(`${process.cwd()}/SlashCommands/${dir}/${file}`);

            if (!slashCommand.name || !slashCommand.description) {
                console.log(`[WARNING] Slash command in ${dir}/${file} is missing name or description`);
                continue;
            }

            client.slashCommands.set(slashCommand.name, slashCommand);
            
            // استخدام data.toJSON() للأوامر التي تحتوي على subcommands
            if (slashCommand.data && typeof slashCommand.data.toJSON === 'function') {
                arrayOfSlashCommands.push(slashCommand.data.toJSON());
            } else {
                arrayOfSlashCommands.push({
                    name: slashCommand.name,
                    description: slashCommand.description,
                    options: slashCommand.options || [],
                    defaultPermission: slashCommand.defaultPermission || true
                });
            }
        }
    }

    // تسجيل الأوامر المائلة عند جاهزية البوت
    client.once("ready", async () => {
        try {
            console.log(`[Slash Commands] Starting registration of ${arrayOfSlashCommands.length} commands...`);

            const rest = new REST({ version: '9' }).setToken(client.token);

            // تسجيل الأوامر بشكل عام (Global)
            await rest.put(
                Routes.applicationCommands(client.user.id),
                { body: arrayOfSlashCommands }
            );

            console.log(`[Slash Commands] Successfully registered ${arrayOfSlashCommands.length} global commands!`);
        } catch (error) {
            console.error('[Slash Commands Error] Failed to register commands:', error);
        }
    });
};
