# IdentityV進行管理bot

Discord上でIdentityV（第五人格）の2チーム対抗BO5大会を進行するためのDiscord Botです。

## 機能

- 特別ルールを含むBO5の試合進行管理
- チーム・先攻登録
- 陣営選択記録
- マップのBan/Pick記録
- キャラクターのBan/Pick記録
- 試合結果の記録・表示
- スコア集計
- 入力内容の取り消し

## コマンド

| コマンド | 説明 |
|---|---|
| `\setup` | 対戦する2チームと先攻チームを登録します。 |
| `\matchprep` | 陣営選択およびマップBan/Pickを行います。 |
| `\banpick` | 各試合のキャラクターBan/Pickを行います。 |
| `submit` | 試合結果を入力します。 |
| `\result` | 現在の試合状況および最終結果を表示します。 |
| `\undo` | 直前の入力を取り消します。 |

## セットアップ

1. Node.jsをインストール
2. 依存パッケージをインストール
    ```
    npm install
    ```
3. `config.json`を作成し、以下の情報を設定
    - Discord BotアカウントのClient ID
    - Discord BotアカウントのToken
    - 実行するサーバーのGuild ID
4. Discord Botアカウントの実行するサーバーへの招待
5. スラッシュコマンドの登録
    ```
    node deploy-commands.js
    ```
6. Botの起動
    ```
    node index.js
    ```

## 使用技術

- JavaScript
- Node.js
- discord.js
