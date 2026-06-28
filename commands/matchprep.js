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
    createPermissionFilter
} = require('../utils/matchUtils');
const DATA_DIR = path.join(__dirname, '../data');
const MAPS = require('../data/maps.json');

module.exports = {
    data: new SlashCommandBuilder()
        .setName('matchprep')
        .setDescription('試合の準備（陣営選択とマップBAN/PICK）をするめじ'),

    async execute(interaction) {
        const filePath = path.join(DATA_DIR, 'matchState.json');

        if (!fs.existsSync(filePath)) {
            return interaction.reply({
                content: '❌ 先に `/setup` するめじ。',
                flags: MessageFlags.Ephemeral
            });
        }

        const state = JSON.parse(fs.readFileSync(filePath, 'utf-8'));
        const latest = getLatestMatchState(state);

        if (!latest || latest.status !== 'needsMapPick') {
            return interaction.reply({
                content: '⚠ マップ準備のタイミングじゃないめじ。',
                flags: MessageFlags.Ephemeral
            });
        }

        const currentRound = latest.round;
        const currentMatch = state.matches[currentRound];
        const isFirstTeamStarting = currentRound % 2 === 1;
        const firstTeam = isFirstTeamStarting
            ? (state.first === 'A' ? state.teamA : state.teamB)
            : (state.first === 'A' ? state.teamB : state.teamA);
        const secondTeam = firstTeam === state.teamA ? state.teamB : state.teamA;

        const sideSelect = new StringSelectMenuBuilder()
            .setCustomId(`side_select_${currentRound}`)
            .setPlaceholder(`${firstTeam.name}：前半戦の陣営を選ぶめじ。`)
            .addOptions([
                { label: 'ハンター', value: 'hunter' },
                { label: 'サバイバー', value: 'survivor' }
            ]);

        await interaction.reply({
            content:
                `🎯 第${currentRound}戦の準備めじ。\n` +
                `<@&${firstTeam.id}> まず使用する陣営（ハンター / サバイバー）を選ぶめじ。\n` +
                `※ 時間制限30秒！`,
            components: [new ActionRowBuilder().addComponents(sideSelect)]
        });

        const reply = await interaction.fetchReply();

        const sideCollector = reply.createMessageComponentCollector({
            componentType: ComponentType.StringSelect,
            time: 30000,
            filter: createPermissionFilter(`side_select_${currentRound}`, firstTeam.id)
        });

        sideCollector.on('collect', async i => {
            const side = i.values[0];
            currentMatch.firstHalf.hunterSide = side === 'hunter' ? firstTeam.name : secondTeam.name;
            currentMatch.secondHalf.hunterSide = side === 'hunter' ? secondTeam.name : firstTeam.name;

            const pickedMaps = new Set();
            for (let r = 1; r < currentRound; r++) {
                const picked = state.matches[r]?.mapPick;
                if (typeof picked === 'string' && picked.trim()) {
                    pickedMaps.add(picked);
                }
            }

            const banCandidates = MAPS
                .filter(map => typeof map === 'string' && map.trim().length > 0)
                .filter(map => !pickedMaps.has(map));

            let banSelect;
            try {
                banSelect = new StringSelectMenuBuilder()
                    .setCustomId(`map_ban_${currentRound}`)
                    .setPlaceholder(`${firstTeam.name}：BANするマップを選ぶめじ。`)
                    .addOptions(
                        banCandidates.map(map => ({
                            label: String(map),
                            value: String(map)
                        }))
                    );
            } catch (err) {
                console.error('BANメニュー構築エラー:', err);
                return interaction.followUp({
                    content: '❌ BANメニューの作成でミスったみたいめじ…マップデータを確認してほしいめじ…',
                    ephemeral: true
                });
            }

            await i.update({
                content: `🎯 陣営が決まっためじ！：<@&${firstTeam.id}> → **${side === 'hunter' ? 'ハンター' : 'サバイバー'}**` +
                    `\n🧭 続いてマップBANめじ。`,
                components: [new ActionRowBuilder().addComponents(banSelect)]
            });

            const banCollector = reply.createMessageComponentCollector({
                componentType: ComponentType.StringSelect,
                time: 30000,
                filter: createPermissionFilter(`map_ban_${currentRound}`, firstTeam.id)
            });

            banCollector.on('collect', async i2 => {
                const bannedMap = i2.values[0];
                currentMatch.mapBan.push(bannedMap);

                const pickCandidates = banCandidates
                    .filter(map => typeof map === 'string' && map.trim() !== '')
                    .filter(map => map !== bannedMap);

                let pickSelect;
                try {
                    pickSelect = new StringSelectMenuBuilder()
                        .setCustomId(`map_pick_${currentRound}`)
                        .setPlaceholder(`${secondTeam.name}：PICKするマップを選ぶめじ。`)
                        .addOptions(
                            pickCandidates.map(map => ({
                                label: String(map),
                                value: String(map)
                            }))
                        );
                } catch (err) {
                    console.error('PICKメニュー構築エラー:', err);
                    return interaction.followUp({
                        content: '❌ PICKメニューの作成でエラーが出ためじ…マップを見直してほしいめじ…',
                        ephemeral: true
                    });
                }

                await i2.update({
                    content: `🚫 <@&${firstTeam.id}> は **${bannedMap}** をBANしためじ！\n` +
                        `次は <@&${secondTeam.id}> のマップPICKめじ。`,
                    components: [new ActionRowBuilder().addComponents(pickSelect)]
                });

                const pickCollector = reply.createMessageComponentCollector({
                    componentType: ComponentType.StringSelect,
                    time: 30000,
                    filter: createPermissionFilter(`map_pick_${currentRound}`, secondTeam.id)
                });

                pickCollector.on('collect', async i3 => {
                    const pickedMap = i3.values[0];
                    currentMatch.mapPick = pickedMap;

                    fs.writeFileSync(filePath, JSON.stringify(state, null, 2), 'utf-8');

                    await i3.update({
                        content:
                            `✅ 第${currentRound}戦の試合準備が完了しましめじ！\n\n` +
                            `- 陣営：${currentMatch.firstHalf.hunterSide} → ハンター\n` +
                            `- BAN：${bannedMap}\n` +
                            `- PICK：${pickedMap}`,
                        components: []
                    });
                });

                pickCollector.on('end', async collected => {
                    if (!collected.size) {
                        try {
                            await interaction.editReply({
                                content: `⌛ <@&${secondTeam.id}> のマップPICKが間に合わなかっためじ…UIを閉じるめじ。`,
                                components: [new ActionRowBuilder().addComponents(
                                    new StringSelectMenuBuilder(pickSelect).setDisabled(true)
                                )]
                            });
                        } catch (err) {
                            console.warn('PICK UI無効化エラー:', err);
                        }
                    }
                });
            });

            banCollector.on('end', async collected => {
                if (!collected.size) {
                    try {
                        await interaction.editReply({
                            content: `⌛ <@&${firstTeam.id}> のマップBANが間に合わなかっためじ…UIを閉じるめじ。`,
                            components: [new ActionRowBuilder().addComponents(
                                new StringSelectMenuBuilder(banSelect).setDisabled(true)
                            )]
                        });
                    } catch (err) {
                        console.warn('BAN UI無効化エラー:', err);
                    }
                }
            });
        });

        sideCollector.on('end', async collected => {
            if (!collected.size) {
                try {
                    await interaction.editReply({
                        content: `⌛ <@&${firstTeam.id}> の陣営選択が間に合わなかっためじ…UIを閉じるめじ。`,
                        components: [new ActionRowBuilder().addComponents(
                            new StringSelectMenuBuilder(sideSelect).setDisabled(true)
                        )]
                    });
                } catch (err) {
                    console.warn('Side UI無効化エラー:', err);
                }
            }
        });
    }
};
