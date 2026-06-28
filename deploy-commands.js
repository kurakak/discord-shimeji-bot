const { REST, Routes } = require('discord.js');
const { BOT1, GUILD_ID, USE_GLOBAL_DEPLOY } = require('./config.json');
const fs = require('node:fs');

const commands = [];
const commandFiles = fs.readdirSync('./commands').filter(file => file.endsWith('.js'));

for (const file of commandFiles) {
	const command = require(`./commands/${file}`);
	commands.push(command.data.toJSON());
}

const rest = new REST({ version: '10' }).setToken(BOT1.TOKEN);

(async () => {
	try {
		console.log(`🔄 Deploying ${commands.length} application (/) commands...`);

		let route;
		if (USE_GLOBAL_DEPLOY) {
			// ✅ グローバルデプロイ（本番用・全体公開）
			route = Routes.applicationCommands(BOT1.CLIENT_ID);
		} else {
			// 🧪 ギルド限定デプロイ（開発用・即時反映）
			route = Routes.applicationGuildCommands(BOT1.CLIENT_ID, GUILD_ID);
		}

		const data = await rest.put(route, { body: commands });
		console.log(`✅ Successfully deployed ${data.length} commands.`);
	} catch (error) {
		console.error('❌ Error deploying commands:', error);
	}
})();
