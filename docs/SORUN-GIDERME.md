# Sorun giderme ve kaldırma

Aşağıdaki `npm` komutlarını, içinde `package.json` olan köprü klasöründen çalıştır. Finder’daki klasörü Terminal’e sürükleme adımı için [ana rehbere](../README.md#3-bu-klasörden-kurulumu-çalıştır) dön.

| Gördüğün durum | Yapacağın işlem |
| --- | --- |
| `command not found: node` veya `npm` | Node.js LTS yüklemesini bitir ve yeni bir Terminal penceresi aç. |
| `command not found: codex` veya `claude` | Önce resmi yükleme adımını tamamla. Ardından Terminal’de `export PATH="$HOME/.local/bin:$PATH"` çalıştır. `codex --version` ve `claude --version` ile kontrol et. Bu satırı sonraki Terminaller için `~/.zshrc` dosyana ekleyebilirsin. |
| `npm` bir `package.json` dosyası bulamıyor | Yanlış klasördesin. Finder’dan içinde `package.json` olan klasöre geç. |
| Giriş hatası veya `signed_in: false` | `npm run check` ile hangi hesabın sorun çıkardığına bak. `codex login` veya `claude auth login` ile doğru hesabı seç. |
| Codex aracı görünmüyor | Terminal’de `codex mcp get --json codex-claude-koprusu` çalıştır. Kayıt ve doğru dosya yolu varsa Codex’i tamamen kapatıp aç ve yeni bir yerel sohbet başlat. |
| Claude Code aracı görünmüyor | Terminal’de `claude mcp get claude-codex-koprusu` çalıştır. **User config** ve **Connected** beklenir. Yeni bir Claude Code oturumunda `/mcp` ile tekrar bak. |
| Hook görünmüyor | Yerel bir Codex oturumunda **Settings → Hooks** veya CLI’da `/hooks` ile bak. `codex features list\|grep hooks` çıktısında `hooks` için son sütun `true` olmalı. Kullanıcı ayarında kapalıysa `codex features enable hooks` çalıştır. Şirket politikası yönetiyorsa yöneticine danış. |
| Görev kimliği eksik veya “Bu görev etkin değil” | İki hook’a da güven verildiğini kontrol et. Yeni bir yerel Codex sohbeti aç ve örneği tekrar gönder. Her görev kendi kimliğini alır. |
| Aynı isimle başka kurulum | Var olan köprü bu klasörden kurulmamış. `codex mcp get --json codex-claude-koprusu` veya `claude mcp get claude-codex-koprusu` çıktısındaki yolu kontrol et. Eski kurulumun kendi kaldırma rehberini kullan ve ardından [kurulum adımını](../README.md#3-bu-klasörden-kurulumu-çalıştır) yeniden uygula. |
| **running** | Aynı `job_id` ile sonuç aracını çağırmaya devam et. Süre sınırı beş dakikadır. |
| **failed**, **cancelled** veya **stale** | İnceleme tamamlanmamıştır. Araç mesajını oku. Kota hatasında hesabının limitini, bağlantı hatasında ağını ve `npm run check` sonucunu kontrol et. Değişen dosya varsa güncel taslağı gönder. |
| Klasörü taşıdın veya Node.js’in yolu değişti | Önce klasörü eski yerine al. Oradan kaldırmayı çalıştır. Klasörü yeni yerine taşı ve kurulumu yeniden çalıştır. Yeni hook tanımını Codex’ten inceleyip güven ver. |

## Güncelleme

Köprü klasöründe sana verilen yeni sürümün dosyalarını kullan. Çalışan Codex ve Claude oturumlarını kapat. `npm ci --ignore-scripts`, `npm test` ve `npm run setup` çalıştır. Codex değişen bir hook için yeniden güven isterse tanımı inceleyip onayla. [Ana rehberdeki iki deneme mesajını](../README.md) tekrar kullan.

## Kaldırma

1. Codex ve Claude uygulamalarını **⌘ + Q** ile tamamen kapat. Terminal’deki etkileşimli Codex ve Claude Code oturumlarından da çık.
2. Codex CLI ve Claude Code hâlâ yüklüyken köprü klasöründe `npm run remove` çalıştır. Komut bu klasöre ait iki MCP kaydını ve iki Codex hook’unu kaldırır. Claude Desktop için [ayrı kaldırma adımını](CLAUDE-DESKTOP.md#kaldırma) kullan.
3. `~/.claude/CLAUDE.md` içine [isteğe bağlı talimatı](GUNLUK-KULLANIM.md) eklediysen sadece onun metnini kaldır.
4. Uygulamaları açıp köprü kaydının listeden kalktığını kontrol et. Artık istersen indirdiğin köprü klasörünü Finder’dan Çöp Sepeti’ne taşı.

Klasör ya da iki komuttan biri önceden silindiyse veya kaldırma yarıda kaldıysa Codex’in **Settings → Hooks** ekranından eski klasörün `hook.mjs` dosyasını kullanan iki hook’u devre dışı bırak. Yolları doğruladıktan sonra Terminal’de `codex mcp remove codex-claude-koprusu` ve `claude mcp remove claude-codex-koprusu -s user` çalıştır. Benzer isimde farklı kurulumlar varsa önce `mcp get` ile yolu ve kapsamı doğrula. Bir CLI artık yoksa kayıtlarını kaldırmak için o aracı yeniden kurabilir veya kendi ayar ekranı hâlâ açıksa kaydı oradan kaldırabilirsin. Gerekirse kullanıcı `hooks.json` dosyasından yalnız iki eski köprü kaydını kaldır. Ortak ayar dosyasını bütünüyle silme.

Codex köprüsünün geçici görev durumu varsayılan olarak `~/.codex/tools/codex-claude-koprusu/state` altında kalır. Oradaki eski kayıtları silmek istersen, o yolu kullanan başka bir kurulum olmadığını kontrol edip yalnızca `state` klasörünü Finder’dan Çöp Sepeti’ne taşı.
