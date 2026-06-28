const {
    SlashCommandBuilder,
    ActionRowBuilder,
    StringSelectMenuBuilder,
    TextInputBuilder,
    ModalBuilder,
    TextInputStyle,
    MessageFlags,
    ComponentType
} = require('discord.js');
const fs = require('fs');
const path = require('path');

const {
    getLatestMatchState,
    determineWinner,
    formatMatchResult
} = require('../utils/matchUtils');
const DATA_DIR = path.join(__dirname, '../data');
const HUNTERS = require('../data/hunters.json');

module.exports = {
    data: new SlashCommandBuilder()
        .setName('submit')
        .setDescription('試合結果を入力するめじ'),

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
        if (latest.status === 'finished') {
            return interaction.reply({
                content: `✅ 大会はすでに終了してるめじ。\n🎉 勝者: **${latest.winner}**（${latest.reason}）`,
                flags: MessageFlags.Ephemeral
            });
        }
        if (!latest || !['needsFirstHalfResult', 'needsMatchResult'].includes(latest.status)) {
            return interaction.reply({
                content: '❌ 結果入力のタイミングじゃないめじ。',
                flags: MessageFlags.Ephemeral
            });
        }

        const round = latest.round;
        const half = latest.status === 'needsFirstHalfResult' ? 'firstHalf' : 'secondHalf';
        const match = state.matches[round][half];
        const hunterRoleId = [state.teamA, state.teamB].find(t => t.name === match.hunterSide).id;

        if (!interaction.member.roles.cache.has(hunterRoleId)) {
            return interaction.reply({
                content: '❌ この操作はハンターがやるめじ',
                flags: MessageFlags.Ephemeral
            });
        }

        await interaction.reply({
            content: '🎯 試合結果の入力を開始するめじ'
        });

        const bannedHunters = new Set(match.hunterBan ?? []);
        const availableHunters = HUNTERS.filter(name => !bannedHunters.has(name));

        const hunterMenus = [];
        const pageSize = 25;
        for (let i = 0; i < availableHunters.length; i += pageSize) {
            const chunk = availableHunters.slice(i, i + pageSize);
            const menu = new StringSelectMenuBuilder()
                .setCustomId(`submit_hunter_${i / pageSize}`)
                .setPlaceholder('使用したハンターを選択')
                .setMinValues(1)
                .setMaxValues(1)
                .addOptions(chunk.map(name => ({ label: name, value: name })));
            hunterMenus.push(new ActionRowBuilder().addComponents(menu));
        }

        const escapeOptions = Array.from({ length: 5 }, (_, i) => ({ label: `${i}人脱出`, value: `${i}` }));
        const escapeMenu = new StringSelectMenuBuilder()
            .setCustomId('submit_escape')
            .setPlaceholder('サバイバーの脱出人数')
            .addOptions(escapeOptions)
            .setMinValues(1)
            .setMaxValues(1);

        const pointHolderOptions = [
            { label: '脱出失敗', value: 'caught' },
            { label: '脱出成功', value: 'escaped' }
        ];
        const pointHolderMenu = new StringSelectMenuBuilder()
            .setCustomId('submit_ph')
            .setPlaceholder('ポイントホルダーの脱出可否')
            .addOptions(pointHolderOptions)
            .setMinValues(1)
            .setMaxValues(1);

        const row2 = new ActionRowBuilder().addComponents(escapeMenu);
        const row3 = new ActionRowBuilder().addComponents(pointHolderMenu);

        const resultMsg = await interaction.followUp({
            content: '📝 以下を順に入力するめじ',
            components: [...hunterMenus, row2, row3],
            fetchReply: true
        });

        const collector = resultMsg.createMessageComponentCollector({
            componentType: ComponentType.StringSelect,
            time: 120000
        });

        let hunter = null, escapeCount = null, pointHolder = null;

        const pointMap = {
            0: { hunter: 5, survivor: 0 },
            1: { hunter: 3, survivor: 1 },
            2: { hunter: 2, survivor: 2 },
            3: { hunter: 1, survivor: 3 },
            4: { hunter: 0, survivor: 5 }
        };

        async function finalizeResult() {
            const checkRounds = [1, 2, 3].filter(r => r < round);
            const isHunterDuplicate = checkRounds.some(r => {
                const m = state.matches[r];
                if (!m) return false;

                return ['firstHalf', 'secondHalf'].some(halfKey => {
                    const picked = m[halfKey]?.hunterPick;
                    const side = m[halfKey]?.hunterSide;
                    return side === match.hunterSide && picked === match.hunterPick;
                });
            });

            if (isHunterDuplicate) {
                state.result = {
                    status: 'finished',
                    winner: [state.teamA, state.teamB].find(t => t.name !== match.hunterSide).name,
                    reason: 'ルール違反'
                };
                fs.writeFileSync(filePath, JSON.stringify(state, null, 2));
                await interaction.followUp({
                    content: `❌ ハンター「${match.hunterPick}」はグローバルBANに入ってるめじ。\n🎉 勝者: **${[state.teamA, state.teamB].find(t => t.name !== match.hunterSide).name}**（勝利条件:ルール違反）`
                });
                const detailedResult = formatMatchResult(state);
                await interaction.channel.send({
                    content: `@everyone\n試合が終了しましめじ！\n\n${detailedResult}`
                });
                collector.stop();
                await resultMsg.delete();
                return true;
            }

            fs.writeFileSync(filePath, JSON.stringify(state, null, 2));

            if (latest.status === 'needsMatchResult') {
                const fullMatch = state.matches[round];
                const result = fullMatch.result;

                let roundPointA = 0;
                let roundPointB = 0;

                const { firstHalf, secondHalf } = fullMatch;
                const isTeamAHunterFirst = firstHalf.hunterSide === state.teamA.name;

                if (isTeamAHunterFirst) {
                    roundPointA += firstHalf.result.hunterPoint + secondHalf.result.survivorPoint;
                    roundPointB += firstHalf.result.survivorPoint + secondHalf.result.hunterPoint;
                } else {
                    roundPointA += firstHalf.result.survivorPoint + secondHalf.result.hunterPoint;
                    roundPointB += firstHalf.result.hunterPoint + secondHalf.result.survivorPoint;
                }

                let winner;
                if (roundPointA > roundPointB) {
                    winner = state.teamA.name;
                } else if (roundPointA < roundPointB) {
                    winner = state.teamB.name;
                } else {
                    winner = 'draw';
                }

                const prev = state.matches[round - 1]?.result;
                const prevPointA = prev?.pointA ?? 0;
                const prevPointB = prev?.pointB ?? 0;

                let bonusPointA = 0;
                let bonusPointB = 0;

                for (const halfItem of [firstHalf, secondHalf]) {
                    if (halfItem.result.pointHolder) {
                        const survivorTeam = halfItem.hunterSide === state.teamA.name ? state.teamB.name : state.teamA.name;
                        if (survivorTeam === state.teamA.name) {
                            bonusPointA += 1;
                        } else {
                            bonusPointB += 1;
                        }
                    }
                }

                result.winner = winner;
                result.pointA = prevPointA + roundPointA + bonusPointA;
                result.pointB = prevPointB + roundPointB + bonusPointB;

                fs.writeFileSync(filePath, JSON.stringify(state, null, 2));
            }

            const winnerResult = determineWinner(state);
            if (winnerResult.winner) {
                state.result = {
                    status: 'finished',
                    winner: winnerResult.winner,
                    reason: winnerResult.reason
                };
                fs.writeFileSync(filePath, JSON.stringify(state, null, 2));
                await interaction.followUp({
                    content: `🎉 勝者: **${winnerResult.winner}**（勝利条件: ${winnerResult.reason}）`
                });
                const detailedResult = formatMatchResult(state);
                await interaction.channel.send({
                    content: `@everyone\n試合が終了しましめじ！\n\n${detailedResult}`
                });
            } else {
                const summary = `
【第${round}回戦 - ${half === 'firstHalf' ? '前半' : '後半'}の結果】
使用ハンター: ${match.hunterPick}
サバイバー脱出人数: ${escapeCount}人
ハンター獲得ポイント: ${match.result.hunterPoint}
ポイントホルダー脱出: ${match.result.pointHolder ? '成功' : '失敗'}
${match.result.duration ? `試合時間: ${Math.floor(match.result.duration / 60)}分${match.result.duration % 60}秒` : ''}
                `.trim();
                await interaction.followUp({ content: `✅ 結果を保存しましめじ。\n${summary}` });
            }

            collector.stop();
            await resultMsg.delete();
            return false;
        }

        collector.on('collect', async i => {
            if (i.customId.startsWith('submit_hunter')) {
                hunter = i.values[0];
                await i.deferUpdate();
            } else if (i.customId === 'submit_escape') {
                escapeCount = i.values[0];
                await i.deferUpdate();
            } else if (i.customId === 'submit_ph') {
                pointHolder = i.values[0];

                if (hunter && escapeCount !== null && pointHolder !== null) {
                    if (round === 5) {
                        const modal = new ModalBuilder()
                            .setCustomId('duration_modal')
                            .setTitle('試合時間の入力（分:秒）')
                            .addComponents(
                                new ActionRowBuilder().addComponents(
                                    new TextInputBuilder()
                                        .setCustomId('duration_input')
                                        .setLabel('試合時間（分:秒）')
                                        .setStyle(TextInputStyle.Short)
                                        .setPlaceholder('例: 6:32')
                                        .setRequired(true)
                                )
                            );

                        await i.showModal(modal);

                        try {
                            const submitted = await i.awaitModalSubmit({ time: 60000 });
                            const value = submitted.fields.getTextInputValue('duration_input');

                            const matchTimeRegex = /^(\d{1,2}):([0-5]\d)$/;
                            const matchResult = value.match(matchTimeRegex);

                            if (!matchResult) {
                                await submitted.reply({
                                    content: '❌ 入力フォーマット間違ってるめじ。「分:秒」で入力するめじ。',
                                    flags: MessageFlags.Ephemeral
                                });
                                return;
                            }

                            const minutes = parseInt(matchResult[1], 10);
                            const seconds = parseInt(matchResult[2], 10);
                            const duration = minutes * 60 + seconds;

                            match.hunterPick = hunter;
                            match.result = {
                                hunterPoint: pointMap[escapeCount].hunter,
                                survivorPoint: pointMap[escapeCount].survivor,
                                pointHolder: pointHolder === 'escaped',
                                duration
                            };

                            fs.writeFileSync(filePath, JSON.stringify(state, null, 2));

                            await submitted.reply({
                                content: `⏱️ 試合時間 ${minutes}分${seconds}秒（${duration}秒）を記録しましめじ。`,
                                flags: MessageFlags.Ephemeral
                            });

                            await finalizeResult();

                        } catch (error) {
                            await interaction.followUp({
                                content: '⌛ 試合時間の入力が間に合わなかっためじ。もう一度 `/submit` からやり直せめじ。'
                            });
                            return;
                        }
                    } else {
                        match.hunterPick = hunter;
                        match.result = {
                            hunterPoint: pointMap[escapeCount].hunter,
                            survivorPoint: pointMap[escapeCount].survivor,
                            pointHolder: pointHolder === 'escaped'
                        };
                        fs.writeFileSync(filePath, JSON.stringify(state, null, 2));

                        await finalizeResult();
                    }
                } else {
                    await i.deferUpdate();
                }
            }
        });

        collector.on('end', async collected => {
            if (!collected.size) {
                await interaction.editReply({
                    content: '⌛ 入力が間に合わなかっためじ。もう一度 `/submit` からやり直せめじ。',
                    components: []
                });
            }
        });
    }
};
