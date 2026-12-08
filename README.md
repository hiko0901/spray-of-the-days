# spray of the days

オリジナル楽曲「spray of the days」(1:53) と完全に同期して展開する、一人称視点の3Dオーディオビジュアル作品です。
子供の頃に公園で遊んだバスケットボールを軸に、世界が公園 → 高校の体育館 → 田舎の駅のホーム → 夕暮れの街へと塗り変わっていきます。
世界は紙とインクだけの奥行きの浅い絵本のような線画で描かれ、ボールだけが当時の色と立体感のまま残っています。
最後はミサ曲のような和音とともに、過ごしてきた日々の断片が波のように広がっていきます。

**▶作品を聴く、見る:** https://hiko0901.github.io/spray-of-the-days/
(PC の Chrome / Safari / Edge 推奨。音が出ます)

**楽曲ポートフォリオ:** https://canva.link/kzmuxneccxi0a2f

---

## 技術的なポイント

- **楽曲の実測に基づく設計**: 書き出したWAVをPython(numpy)で解析し、セクション境界の実際の「入り」(32.5 / 67.5 / 85.0 / 98.0秒)、テンポ(110 BPM)、ディレイ高音の入り(49.95秒)と抜け(56.5秒)、帯域ごとの音量分布を測定してから演出を組んだ。
- **重力の導入**: ボールと床の雫は同じ重力加速度を有している。ボールは波打つ液面の上で実際に跳ねる。持ち上がった雫も放物線で必ず床へ戻る。
- **ディレイの可視化**: 波紋は特定間隔のエコーの列として生成され、実際の波のように減衰していく。

## 使用技術

Three.js r160 (WebGL2) / カスタムGLSLシェーダー(ShaderMaterial と onBeforeCompile による注入) / EffectComposer + UnrealBloomPass / Web Audio API (AnalyserNode) / Canvas 2D(手続き的テクスチャ) / Vanilla JavaScript (ES Modules)
