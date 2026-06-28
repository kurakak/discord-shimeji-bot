const {
    SlashCommandBuilder,
    ActionRowBuilder,
    StringSelectMenuBuilder,
    MessageFlags,
    ComponentType
} = require('discord.js');
const fs = require('fs');
const path = require('path');

const { 
    getLatestMatchState, 
    collectPastPicks 
} = require('../utils/matchUtils');
const DATA_DIR = path.join(__dirname, '../data');
const SURVIVORS = require('../data/survivors.json');
const HUNTERS = require('../data/hunters.json');

const BANPICK_CONFIG = {
    1: { sBan1: 1, hBan: 0, sPick1: 2, sBan2: 1, sPick2: 1, sBan3: 1, sPick3: 1 },
    2: { sBan1: 2, hBan: 0, sPick1: 2, sBan2: 1, sPick2: 1, sBan3: 1, sPick3: 1 },
    3: { sBan1: 2, hBan: 2, sPick1: 2, sBan2: 2, sPick2: 1, sBan3: 1, sPick3: 1 },
    4: { sBan1: 3, hBan: 3, sPick1: 2, sBan2: 1, sPick2: 1, sBan3: 1, sPick3: 1 },
    5: { sBan1: 3, hBan: 3, sPick1: 2, sBan2: 1, sPick2: 1, sBan3: 1, sPick3: 1 },
};

const PHASES = [
    { key: 'sBan1', label: 'サバイバーBAN', target: 'survivorBan' },
    { key: 'hBan',   label: 'ハンターBAN', target: 'hunterBan' },
    { key: 'sPick1', label: 'サバイバーPICK（先攻PICK枠）', target: 'survivorPick_firstTwo' },
    { key: 'sBan2', label: 'サバイバーBAN', target: 'survivorBan' },
    { key: 'sPick2', label: 'サバイバーPICK', target: 'survivorPick' },
    { key: 'sBan3', label: 'サバイバーBAN', target: 'survivorBan' },
    { key: 'sPick3', label: 'サバイバーPICK', target: 'survivorPick' },
];

module.exports = {
    data: new SlashCommandBuilder()
        .setName('banpick')
        .setDescription('試合のキャラBAN/PICKをするめじ'),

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
        } catch (err) {
            return interaction.reply({
                content: '❌ matchState.json の読み込みに失敗しました。',
                flags: MessageFlags.Ephemeral
            });
        }
        const latest = getLatestMatchState(state);

        if (!latest || !['needsFirstHalfPick', 'needsSecondHalfPick'].includes(latest.status)) {
            return interaction.reply({
                content: '❌ BAN/PICKのタイミングじゃないめじ。',
                flags: MessageFlags.Ephemeral
            });
        }

        const round = latest.round;
        const half = latest.status === 'needsFirstHalfPick' ? 'firstHalf' : 'secondHalf';
        const match = state.matches[round][half];
        const config = BANPICK_CONFIG[round];
        const teams = [state.teamA, state.teamB];

        const hunterTeamId = teams.find(t => t.name === match.hunterSide).id;
        const survivorTeamId = teams.find(t => t.name !== match.hunterSide).id;
        const hunterTeamName = match.hunterSide;
        const survivorTeamName = teams.find(t => t.name !== hunterTeamName).name;

        const pastPicks = collectPastPicks(state, round, teams, hunterTeamName, survivorTeamName);

        const halfLabel = half === 'firstHalf' ? '前半' : '後半';


        await interaction.reply({
            content: `🎮 第${round}戦 ${halfLabel} のBAN/PICKをするめじ。`
        });

        async function runBanPickPhase(phaseIndex) {
            if (phaseIndex >= PHASES.length) {
                fs.writeFileSync(filePath, JSON.stringify(state, null, 2), 'utf-8');
                const pickedSurvivors = match.survivorPick.slice(0, 4).join(', ');
                return interaction.channel.send({
                    content: `✅ 第${round}戦 ${halfLabel} のBAN/PICKが完了しましめじ！\n🧑‍🤝‍🧑 サバイバーの編成: ${pickedSurvivors}`
                });
            }

            const phase = PHASES[phaseIndex];
            const count = config[phase.key];
            if (!count) return runBanPickPhase(phaseIndex + 1);

            const isSurvivorPhase = phase.target !== 'survivorBan';
            const teamId = isSurvivorPhase ? survivorTeamId : hunterTeamId;
            const alreadyBanned = new Set([...match.survivorBan, ...match.hunterBan]);
            const alreadyPicked = new Set([...match.survivorPick, ...match.survivorPick_firstTwo]);

            const candidates = (
                phase.target === 'hunterBan' ? HUNTERS : SURVIVORS
            ).filter(c => !alreadyBanned.has(c) && !alreadyPicked.has(c) && !pastPicks.has(c));

            const menus = [];
            const pageSize = 25;

            for (let i = 0; i < candidates.length; i += pageSize) {
                const optionsChunk = candidates.slice(i, i + pageSize).map(c => ({ label: c, value: c }));

                const select = new StringSelectMenuBuilder()
                    .setCustomId(`banpick_${round}_${half}_${phase.key}_${i / pageSize}`)
                    .setPlaceholder(`${count}体選ぶめじ`)
                    .setMinValues(0)
                    .setMaxValues(Math.min(count, optionsChunk.length))
                    .addOptions(optionsChunk);

                menus.push(new ActionRowBuilder().addComponents(select));
            }

            const sentMessage = await interaction.followUp({
                content: `📌 ${phase.label}\n<@&${teamId}> の操作めじ`,
                components: menus,
                fetchReply: true
            });

            const selections = new Set();
            const collector = sentMessage.createMessageComponentCollector({
                componentType: ComponentType.StringSelect,
                time: 60000,
                filter: i => i.member.roles.cache.has(teamId) && i.customId.startsWith(`banpick_${round}_${half}_${phase.key}`)
            });

            collector.on('collect', async i => {
                i.values.forEach(v => selections.add(v));
                await i.deferUpdate();

                if (selections.size === count) {
                    const selected = Array.from(selections);
                    switch (phase.target) {
                        case 'hunterBan':
                            match.hunterBan.push(...selected);
                            break;
                        case 'survivorBan':
                            match.survivorBan.push(...selected);
                            break;
                        case 'survivorPick_firstTwo':
                            if (round <= 3) match.survivorPick_firstTwo.push(...selected);
                            match.survivorPick.push(...selected);
                            break;
                        case 'survivorPick':
                            match.survivorPick.push(...selected);
                            break;
                    }

                    fs.writeFileSync(filePath, JSON.stringify(state, null, 2), 'utf-8');

                    try {
                        await sentMessage.delete();
                    } catch {}

                    await interaction.channel.send({
                        content: `✅ ${phase.label}：${selected.join(', ')}`,
                        components: []
                    });

                    return runBanPickPhase(phaseIndex + 1);
                }
            });

            collector.on('end', async () => {
                if (selections.size < count) {
                    match.hunterBan = [];
                    match.survivorBan = [];
                    match.survivorPick = [];
                    match.survivorPick_firstTwo = [];
                    fs.writeFileSync(filePath, JSON.stringify(state, null, 2), 'utf-8');

                    try {
                        await sentMessage.delete();
                    } catch {}

                    await interaction.followUp({
                        content: `⌛ タイムアウト：${phase.label} が間に合わなかっためじ。もう一度 /banpick からやり直せめじ。`
                    });
                }
            });
        }

        await runBanPickPhase(0);
    }
};
