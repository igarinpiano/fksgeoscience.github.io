# 3Dと「松本の空」に使っているデータ

| ファイル | 中身 | もとのデータ |
| --- | --- | --- |
| `stars.bin` | 8等までの恒星 41,411個。明るい順に1個6バイト（赤経 u16、赤緯 i16、等級 u8、色指数 B-V u8） | [d3-celestial](https://github.com/ofrohn/d3-celestial) 0.7系の `stars.8.json` |
| `sky.json` の `names` `cons` | 星の日本語名、星座の日本語名・中心・星座線 | 同 `starnames.json` `constellations.json` `constellations.lines.json` |
| `milkyway.webp` | 天の川の明るさ（正距円筒図法、左端が赤経0h） | 同 `mw.json` を塗ってぼかしたもの |
| `sky.json` の `ridge` `peaks` | 松本から見た稜線の高さ（0.5°きざみ、北から東まわり）と山の名前 | 国土地理院「[日本の主な山岳標高](https://www.gsi.go.jp/kihonjohochousa/kihonjohochousa41139.html)」の山頂の位置と標高 |
| `../img/earth/land` `sea` `night` `elev` | 陸の色、海の深さの濃淡、街あかり、標高 | NASA Blue Marble / Earth at Night ほか（[three-globe](https://github.com/vasturiano/three-globe) に同梱の画像を加工） |
| `../img/earth/clouds` | 雲 | three-globe の作例に同梱の画像 |
| `../img/earth/coast` | 海岸線までの距離 | [Natural Earth](https://www.naturalearthdata.com/) 1:10m（[world-atlas](https://github.com/topojson/world-atlas) 経由） |
| `../img/moon.webp` | 月面 | [globe.gl](https://github.com/vasturiano/globe.gl) の作例に同梱の画像 |

## 正確さについて

- 恒星時、太陽、月、惑星は `js/astro.js` で計算しています。astronomy-engine と2026年からの10年間・400時刻で比べた差は、太陽 0.01°、月 0.2°、惑星 0.1° 以内でした。
- 惑星の明るさは概算です。土星は環の傾き、水星は位相の影響で1等ほどずれることがあります。
- 稜線は、山頂を頂点とする山形を重ねた近似です。山頂の方角と高さは計算どおりですが、山と山のあいだの形は実際と違います。建物や近くの丘は入れていません。
- 地球の雲は固定の画像で、いまの天気ではありません。昼と夜の境目は現在時刻から計算しています。
- 「空にかざす」は、スマホの方位磁石に松本の偏角（西へ8.0°）を足して真北に直しています。偏角は国土地理院の[磁気図2020.0年値の近似式](https://vldb.gsi.go.jp/sokuchi/geomag/menu_04/index.html)から求めました。磁石そのものの誤差は、手で合わせてもらう前提です。

## ライセンス表示

### d3-celestial

Copyright (c) 2015, Olaf Frohn. All rights reserved.

Redistribution and use in source and binary forms, with or without modification, are permitted provided that the following conditions are met:

1. Redistributions of source code must retain the above copyright notice, this list of conditions and the following disclaimer.

2. Redistributions in binary form must reproduce the above copyright notice, this list of conditions and the following disclaimer in the documentation and/or other materials provided with the distribution.

3. Neither the name of the copyright holder nor the names of its contributors may be used to endorse or promote products derived from this software without specific prior written permission.

THIS SOFTWARE IS PROVIDED BY THE COPYRIGHT HOLDERS AND CONTRIBUTORS "AS IS" AND ANY EXPRESS OR IMPLIED WARRANTIES, INCLUDING, BUT NOT LIMITED TO, THE IMPLIED WARRANTIES OF MERCHANTABILITY AND FITNESS FOR A PARTICULAR PURPOSE ARE DISCLAIMED. IN NO EVENT SHALL THE COPYRIGHT HOLDER OR CONTRIBUTORS BE LIABLE FOR ANY DIRECT, INDIRECT, INCIDENTAL, SPECIAL, EXEMPLARY, OR CONSEQUENTIAL DAMAGES (INCLUDING, BUT NOT LIMITED TO, PROCUREMENT OF SUBSTITUTE GOODS OR SERVICES; LOSS OF USE, DATA, OR PROFITS; OR BUSINESS INTERRUPTION) HOWEVER CAUSED AND ON ANY THEORY OF LIABILITY, WHETHER IN CONTRACT, STRICT LIABILITY, OR TORT (INCLUDING NEGLIGENCE OR OTHERWISE) ARISING IN ANY WAY OUT OF THE USE OF THIS SOFTWARE, EVEN IF ADVISED OF THE POSSIBILITY OF SUCH DAMAGE.

### three-globe / globe.gl

Copyright (c) 2019 Vasco Asturiano（MIT License）
Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
