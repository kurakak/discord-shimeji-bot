const { SlashCommandBuilder, MessageFlags } = require('discord.js');
const fs = require('fs');
const path = require('path');
const { formatMatchResult } = require('../utils/matchUtils');

const DATA_DIR = path.join(__dirname, '../data');

module.exports = {
    data: new SlashCommandBuilder()
        .setName('result')
        .setDescription('現在の試合進行状況や最終結果を確認します'),

    async execute(interaction) {
        const filePath = path.join(DATA_DIR, 'matchState.json');
        if (!fs.existsSync(filePath)) {
            return interaction.reply({
                content: '❌ 先に `/setup` するめじ。',
                flags: MessageFlags.Ephemeral
            });
        }

        let state;
        try {
            state = JSON.parse(fs.readFileSync(filePath, 'utf-8'));
        } catch (e) {
            return interaction.reply({
                content: '❌ 試合データの読み込みに失敗しました。',
                flags: MessageFlags.Ephemeral
            });
        }

        const resultText = formatMatchResult(state);

        await interaction.reply({
            content: resultText,
            flags: MessageFlags.Ephemeral
        });
    }
};
