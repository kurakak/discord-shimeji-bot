const { MessageFlags } = require('discord.js');

function getLatestMatchState(state) {
    if (state.result?.status === 'finished') {
        return {
            status: 'finished',
            winner: state.result.winner,
            reason: state.result.reason
        };
    }

    for (let i = 1; i <= 5; i++) {
        const match = state.matches[i];

        if (match.result.winner === null) {
            if (!match.mapPick) {
                return { round: i, status: 'needsMapPick' };
            }
            if (match.firstHalf.survivorPick.length === 0) {
                return { round: i, status: 'needsFirstHalfPick' };
            }
            if (match.firstHalf.result.hunterPoint === null) {
                return { round: i, status: 'needsFirstHalfResult' };
            }
            if (match.secondHalf.survivorPick.length === 0) {
                return { round: i, status: 'needsSecondHalfPick' };
            }
            return { round: i, status: 'needsMatchResult' };
        }
    }

    return null;
}

function createPermissionFilter(customId, roleId) {
    return i => {
        if (i.customId !== customId) return false;
        if (!i.member.roles.cache.has(roleId)) {
            i.reply({
                content: '❌ この操作を行う権限はないめじ。',
                flags: MessageFlags.Ephemeral
            }).catch(() => {});
            return false;
        }
        return true;
    };
}

function collectPastPicks(state, round, teams, hunterTeamName, survivorTeamName) {
    const picks = new Set();
    for (let i = 1; i < round; i++) {
        const match = state.matches[i];
        for (const halfType of ['firstHalf', 'secondHalf']) {
            const m = match[halfType];
            if (teams.find(t => t.name !== m.hunterSide).name === survivorTeamName && i <= 3)
                (m.survivorPick_firstTwo || []).forEach(c => picks.add(c));
            if (m.hunterSide === hunterTeamName && i <= 3 && m.hunterPick)
                picks.add(m.hunterPick);
        }
    }
    return picks;
}

function determineWinner(state) {
    const winnerCount = {};
    let totalPointA = 0;
    let totalPointB = 0;
    let validSetCount = 0;

    for (let i = 1; i <= 5; i++) {
        const match = state.matches[i];
        if (!match?.result?.winner) continue;

        const { winner, pointA, pointB } = match.result;
        winnerCount[winner] = (winnerCount[winner] || 0) + 1;

        totalPointA += pointA;
        totalPointB += pointB;

        validSetCount++;
    }

    for (const [teamName, count] of Object.entries(winnerCount)) {
        if (teamName !== 'draw' && count >= 3) {
            return { 
                winner: teamName, 
                reason: '3セット先取' 
            };
        }
    }

    if (validSetCount < 5) {
        return { 
            winner: null, 
            reason: '勝利条件到達チームなし' 
        };
    }

    const sortedWinners = Object.entries(winnerCount)
        .filter(([name]) => name !== 'draw')
        .sort((a, b) => b[1] - a[1]);
    if (sortedWinners.length >= 2 && sortedWinners[0][1] > sortedWinners[1][1]) {
        return { 
            winner: sortedWinners[0][0], 
            reason: 'セット数勝ち' 
        };
    }

    if (totalPointA !== totalPointB) {
        return {
            winner: totalPointA > totalPointB ? state.teamA.name : state.teamB.name,
            reason: 'ポイント数勝ち'
        };
    }

    const fifth = state.matches[5];
    const first = fifth?.firstHalf;
    const second = fifth?.secondHalf;

    const duration1 = first?.result?.duration;
    const duration2 = second?.result?.duration;

    if (duration1 > duration2) {
        return { 
            winner: first.hunterSide, 
            reason: '5戦目の試合時間' 
        };
    } else if (duration2 > duration1) {
        return { 
            winner: second.hunterSide, 
            reason: '5戦目の試合時間' 
        };
    }

    return { 
        winner: 'draw', 
        reason: '引き分け' 
    };
}

function formatMatchResult(state) {
    const lines = [];
    const latest = getLatestMatchState(state);

    lines.push(`🔍 **現在の試合状況**`);
    lines.push(`${state.teamA.name} vs ${state.teamB.name}`);
    lines.push(`第1試合の先攻: ${state.first === 'A' ? state.teamA.name : state.teamB.name}`);
    if (latest) {
        switch (latest.status) {
            case 'finished':
                lines.push(`現在の状況：試合終了`);
                break;
            case 'needsMapPick':
                lines.push(`現在の状況：第${latest.round}戦 試合準備`);
                break;
            case 'needsFirstHalfPick':
                lines.push(`現在の状況：第${latest.round}戦 前半準備`);
                break;
            case 'needsFirstHalfResult':
                lines.push(`現在の状況：第${latest.round}戦 前半試合中`);
                break;
            case 'needsSecondHalfPick':
                lines.push(`現在の状況：第${latest.round}戦 後半準備`);
                break;
            case 'needsMatchResult':
                lines.push(`現在の状況：第${latest.round}戦 後半試合中`);
                break;
            default:
                lines.push(`現在の状況：未知の状態（エラーの可能性があるめじ…）`);
                break;
        }
    } else {
        lines.push(`状態が不明めじ。マッチ情報確認しろめじ。`)
    }
    lines.push('');

    for (let r = 1; r <= 5; r++) {
        const match = state.matches[r];
        if (!match || match.firstHalf?.result?.hunterPoint === null) continue;

        lines.push(`📦 **第${r}戦${match.mapPick ? `（${match.mapPick}）` : ''}**`);

        for (const half of ['firstHalf', 'secondHalf']) {
            const h = match[half];
            if (!h) continue;

            lines.push(`- ${half === 'firstHalf' ? '前半' : '後半'}（${h.hunterSide || '不明'} ハンター）: ${h.hunterPick || '未登録'}`);

            if (h.result?.hunterPoint !== null && h.result?.hunterPoint !== undefined) {
                lines.push(`   - ハンター: ${h.result.hunterPoint}pt / サバイバー: ${h.result.survivorPoint}pt`);
            } else {
                lines.push(`   - ポイント情報: 未入力`);
            }

            if (h.result?.pointHolder !== null && h.result?.pointHolder !== undefined) {
                lines.push(`   - ポイントホルダー: ${h.result.pointHolder ? '脱出成功' : '脱出失敗'}`);
            }

            if (h.result?.duration !== null && h.result?.duration !== undefined) {
                lines.push(`   - 試合時間: ${Math.floor(h.result.duration / 60)}分${h.result.duration % 60}秒`);
            }
        }

        if (match.result?.winner) {
            lines.push(`=> セット勝者: **${match.result.winner}**（A: ${match.result.pointA ?? '-'} / B: ${match.result.pointB ?? '-'}）`);
        } else {
            lines.push('=> セット勝者: 未決定');
        }

        lines.push('');
    }

    if (state.result?.status === 'finished') {
        lines.push(`🎉 **試合終了！**`);
        lines.push(`勝者: **${state.result.winner}**`);
        lines.push(`勝利条件: ${state.result.reason}`);
    } else {
        lines.push(`⌛ 試合はまだ終わってないめじ！まだ頑張れるめじ！`);
    }

    return lines.join('\n');
}



module.exports = {
    getLatestMatchState,
    createPermissionFilter,
    collectPastPicks,
    determineWinner,
    formatMatchResult
};
