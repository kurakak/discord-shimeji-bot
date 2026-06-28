const {
    SlashCommandBuilder,
    MessageFlags
} = require('discord.js');
const fs = require('fs');
const path = require('path');
const { getLatestMatchState } = require('../utils/matchUtils');
const { execute } = require('./submit');
const DATA_DIR = path.join(__dirname, '../data');

module.exports = {
    data: new SlashCommandBuilder()
        .setName('undo')
        .setDescription('直前の入力を取り消すめじ'),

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

        const latest = getLatestMatchState(state);
        const round = latest?.round;

        if (!latest) {
            return interaction.reply({
                content: '⚠️ 元に戻せる操作がないめじ。',
                flags: MessageFlags.Ephemeral
            })
        }

        if (state.result?.status === 'finished') {
            if (state.result.reason === 'ルール違反') {
                const guiltySide = state.result.winner === state.teamA.name ? state.teamB.name : state.teamA.name;
                for (let i = 1; i <= 5; i++) {
                    const match = state.matches[r];
                    if (!match) continue;
                    for (const halfKey of ['firstHalf', 'secondHalf']) {
                        const half = match[halfKey];
                        if (!half) continue;
                        if (half.hunterSide === guiltySide && half.hunterPick) {
                            half.hunterPick = null;
                            half.result.hunterPoint = null;
                            half.result.survivorPoint = null;
                            half.result.pointHolder = null;
                            delete half.result?.duration;
                        }
                    }
                }
            }
            delete state.result;
        }

        const match = state.matches[round];
        const messageParts = [];

        switch (latest.status) {
            case 'needsMatchResult':
                match.secondHalf.hunterBan = [];
                match.secondHalf.survivorBan = [];
                match.secondHalf.survivorPick = [];
                match.secondHalf.survivorPick_firstTwo = [];
                messageParts.push(`第${round}戦の後半戦のキャラBAN・PICKを取り消しためじ。`);
                break;
            case 'needsSecondHalfPick':
                match.firstHalf.hunterPick = null;
                match.firstHalf.result.hunterPoint = null;
                match.firstHalf.result.survivorPoint = null;
                match.firstHalf.result.pointHolder = null;
                delete match.firstHalf?.result?.duration;
                messageParts.push(`第${round}戦の前半戦の対戦結果を取り消しためじ。`);
                break;
            case 'needsFirstHalfResult':
                match.firstHalf.hunterBan = [];
                match.firstHalf.survivorBan = [];
                match.firstHalf.survivorPick = [];
                match.firstHalf.survivorPick_firstTwo = [];
                messageParts.push(`第${round}戦の前半戦のキャラBAN・PICKを取り消しためじ。`);
                break;
            case 'needsFirstHalfPick':
                match.mapBan = [];
                match.mapPick = null;
                match.firstHalf.hunterSide = null;
                match.secondHalf.hunterSide = null;
                messageParts.push(`第${round}戦の試合準備を取り消しためじ。`);
                break;
            case 'needsMapPick':
                if (round === 1){
                    return interaction.reply({
                        content: '⚠️ 取り消せる試合準備、BAN・PICK、対戦結果はないめじ。',
                        flags: MessageFlags.Ephemeral
                    })
                }
                state.matches[round-1].secondHalf.hunterPick = null;
                state.matches[round-1].secondHalf.result.hunterPoint = null;
                state.matches[round-1].secondHalf.result.survivorPoint = null;
                state.matches[round-1].secondHalf.result.pointHolder = null;
                state.matches[round-1].result.winner = null;
                state.matches[round-1].result.pointA = null;
                state.matches[round-1].result.pointB = null;
                messageParts.push(`第${round}戦の前半戦の対戦結果を取り消しためじ。`);
                break;
            default:
                return interaction.reply({
                    content: '⚠️ この状態では取り消せないめじ。',
                    flags: MessageFlags.Ephemeral
                })
        }
        fs.writeFileSync(filePath, JSON.stringify(state, null, 2));

        await interaction.reply({
            content: `♻️ Undo 成功：${messageParts.join('\n')}`
        });
    }
};
