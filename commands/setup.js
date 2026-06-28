const {
    SlashCommandBuilder,
    ActionRowBuilder,
    ButtonBuilder,
    ButtonStyle,
    ComponentType,
    MessageFlags
} = require('discord.js');
const fs = require('fs');
const path = require('path');

const DATA_DIR = path.join(__dirname, '../data');

if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
}

module.exports = {
    data: new SlashCommandBuilder()
        .setName('setup')
        .setDescription('対戦する2チームと先攻チームを登録するめじ。')
        .addRoleOption(option =>
            option.setName('team_a')
                .setDescription('チームAのロール')
                .setRequired(true)
        )
        .addRoleOption(option =>
            option.setName('team_b')
                .setDescription('チームBのロール')
                .setRequired(true)
        ),

    async execute(interaction) {
        const teamA = interaction.options.getRole('team_a');
        const teamB = interaction.options.getRole('team_b');

        if (teamA.id === teamB.id) {
            return interaction.reply({
                content: '⚠ 同じロールが2回選ばれてるめじ...違うチームを登録するめじ！',
                flags: MessageFlags.Ephemeral
            });
        }

        const filePath = path.join(DATA_DIR, `matchState.json`);
        if (fs.existsSync(filePath)) {
            return interaction.reply({
                content: '⚠ もう試合がセットアップされてるみたいめじ！\n新しく始めたいときはデータを消すめじ',
                flags: MessageFlags.Ephemeral
            });
        }

        const matchState = {
            teamA: { id: teamA.id, name: teamA.name },
            teamB: { id: teamB.id, name: teamB.name },
            first: null,

            matches: {}
        };

        for (let i = 1; i <= 5; i++) {
            matchState.matches[i] = {
                mapBan: [],
                mapPick: null,

                firstHalf: {
                    hunterSide: null,
                    hunterBan: [],
                    survivorBan: [],
                    survivorPick: [],
                    survivorPick_firstTwo: [],

                    hunterPick: null,
                    result: {
                        hunterPoint: null,
                        survivorPoint: null,
                        pointHolder:null
                    }
                },

                secondHalf: {
                    hunterSide: null,
                    hunterBan: [],
                    survivorBan: [],
                    survivorPick: [],
                    survivorPick_firstTwo: [],

                    hunterPick: null,
                    result: {
                        hunterPoint: null,
                        survivorPoint: null,
                        pointHolder:null
                    }
                },

                result: {
                    winner: null,
                    pointA: null,
                    pointB: null
                }
            };
        }

        fs.writeFileSync(filePath, JSON.stringify(matchState, null, 2), 'utf-8');

        const row = new ActionRowBuilder().addComponents(
            new ButtonBuilder()
                .setCustomId('select_first_a')
                .setLabel(`先攻：${teamA.name}`)
                .setStyle(ButtonStyle.Primary),
            new ButtonBuilder()
                .setCustomId('select_first_b')
                .setLabel(`先攻：${teamB.name}`)
                .setStyle(ButtonStyle.Secondary)
        );

        await interaction.reply({
            content: `✅ チームを登録しためじ：\n- ${teamA.name}\n- ${teamB.name}\n\nどっちを**先攻**にするめじ？`,
            components: [row]
        });

        const collector = interaction.channel.createMessageComponentCollector({
            componentType: ComponentType.Button,
            time: 30000,
        });

        collector.on('collect', async i => {
            if (i.user.id !== interaction.user.id) {
                return i.reply({ content: 'この操作はセットアップした人がやるめじ。', flags: MessageFlags.Ephemeral });
            }

            matchState.first = i.customId === 'select_first_a' ? 'A' : 'B';

            fs.writeFileSync(filePath, JSON.stringify(matchState, null, 2), 'utf-8');

            await i.update({
                content: `✅ 完了しましめじ！\n\n**先攻**：${matchState.first === 'A' ? teamA.name : teamB.name}`,
                components: []
            });

            collector.stop();
        });

        collector.on('end', () => {
            if (!matchState.first) {
                fs.unlinkSync(filePath);
                interaction.followUp({
                    content: '⌛ あわわ…時間切れめじ！ `/setup` からやり直せめじ。',
                });
            }
        });
    },
};
