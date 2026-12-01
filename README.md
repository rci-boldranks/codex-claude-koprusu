# Codex ↔ Claude Köprüsü

Kod, analiz, plan ve yazı taslakların için ikinci bir inceleme al. Codex’te başladığın işi Claude’a, Claude’da başladığın işi Codex’e incelet. İşi başlatan asistan taslağı hazırlar, eleştirileri değerlendirir ve düzeltmeleri yapar.

| Nerede çalışıyorsun? | Kim inceler? | Nasıl başlar? |
| --- | --- | --- |
| Mac’te Codex uygulaması veya Codex CLI | Claude Code, Anthropic hesabınla | İki Codex hook’una güven verdikten sonra yeni görevlerde otomatik |
| Mac’te Claude Code | Codex CLI, ChatGPT hesabınla | Mesajına “Bunu Codex’e incelet” yazınca |
| Claude Desktop’ın yerel Chat ekranı | Codex CLI, ChatGPT hesabınla | [İsteğe bağlı masaüstü kurulumu](docs/CLAUDE-DESKTOP.md) sonrasında aynı istekle |

Bu rehber yerel macOS oturumları için. Her iki hesap da kendi kullanım kotasından harcar. Şirket verisiyle kullanmadan önce içeriğin iki sağlayıcıya gönderilmesine kurumunun izin verdiğini kontrol et. İlk denemelerde sadece aşağıdaki örnek cümleleri kullan.

## Günlük işte ne işe yarar?

- **Teslimden önce kod hatalarını bul.** İncelemeye ilgili diff’i, beklenen davranışı ve çalıştırdığın testlerin sonucunu ver. Denetçi kapsanmayan durumları ve mevcut davranışı bozan değişiklikleri işaretler.
- **Plan ve rapora ikinci göz ekle.** Çalıştığın yapay zekâdan varsayımları, kaynakları ve açık soruları ayırmasını iste. Denetçi hangi sonuçların kanıta dayandığını ve nerede eksik bilgi olduğunu kontrol eder.
- **Düzeltmeyi aynı görevde kontrol et.** Denetçi `revise` döndürürse ilk asistan gerekçeleri değerlendirir, haklı düzeltmeleri yapar ve güncellenmiş taslağı aynı görevde tekrar gönderir. Her görev en fazla üç deneme kullanır. Tamamlanan turlar ve hatalar ayrı sayılır.
- **Teslimi incelenen sürümle eşleştir.** Codex → Claude yönünde `Stop` hook’u son mesajı ve incelemeye eklenen yerel dosyaların parmak izlerini kontrol eder. Onay, incelenen metne ve dosya sürümüne bağlıdır.
- **Görev bazında kontrol et.** Codex mesajına `[inceleme-yok]` ile başlarsan o görevde inceleme atlanır. Claude Code’da incelemeyi istekle başlatabilir veya paylaşım iznine bağlı bir varsayılan talimat ekleyebilirsin.

[Üç kopyalanabilir kullanım örneği ve inceleme sonuçlarını okuma rehberi](docs/GUNLUK-KULLANIM.md)

## 1. Terminal’i aç ve üç aracı kur

1. **⌘ + Boşluk** tuşlarına bas, **Terminal** yaz ve **Enter**’a bas.
2. Node.js [indirme sayfasından](https://nodejs.org/en/download/) macOS için **LTS** sürümünün `.pkg` yükleyicisini indir. Dosyayı aç, yüklemeyi bitir ve yeni bir Terminal penceresi aç. Köprü Node.js 22 veya üstünü gerektirir.
3. Codex CLI yüklü değilse Terminal’e şu satırı yapıştırıp **Enter**’a bas. [OpenAI kurulum belgesi](https://learn.chatgpt.com/docs/codex/cli)

   ```bash
   curl -fsSL https://chatgpt.com/codex/install.sh | sh
   ```

4. Claude Code komutu yüklü değilse aynı şekilde şu satırı çalıştır. [Anthropic kurulum belgesi](https://code.claude.com/docs/en/quickstart)

   ```bash
   curl -fsSL https://claude.ai/install.sh | bash
   ```

5. Terminal’i kapatıp tekrar aç. Aşağıdaki dört satırın her biri bir sürüm numarası göstermeli.

   ```bash
   node --version
   npm --version
   codex --version
   claude --version
   ```

   Sadece `codex` ya da `claude` için **command not found** görürsen bu Terminal penceresinde `export PATH="$HOME/.local/bin:$PATH"` çalıştır ve sürüm komutunu yeniden dene. Sonraki Terminal pencerelerinde de aynı sorun olursa [sorun giderme](docs/SORUN-GIDERME.md) sayfasına bak.

## 2. Kendi hesaplarına giriş yap

Terminal’de her satırı sırayla çalıştır. Tarayıcı açıldığında doğru iş hesabını seç ve işlemi tamamla.

```bash
codex login
claude auth login
```

Codex için **Sign in with ChatGPT**, Claude için **Claude hesabın** ile giriş yolunu kullan. API anahtarı hazırlamana gerek yok. Mac’te Claude uygulamasında oturumun açık olsa bile Terminal’deki Claude Code oturumunu aşağıdaki komutla kontrol et.

```bash
codex login status
claude auth status
```

Codex’in çıktısında **Logged in using ChatGPT**, Claude’un çıktısında **"loggedIn": true** ve **"authMethod": "claude.ai"** beklenir. Giriş çıktısını ve hesap bilgilerini paylaşma.

## 3. Bu klasörden kurulumu çalıştır

1. Bu GitHub sayfasında yeşil **Code** düğmesine tıkla ve **Download ZIP** seç. ZIP sana zaten gönderildiyse o dosyayı kullan. Finder’da ZIP’e çift tıkla. Açılan klasörde `README.md` ve `package.json` dosyalarını görmelisin.

   Terminal ve Git kullanıyorsan ZIP yerine `git clone https://github.com/rci-boldranks/codex-claude-koprusu.git` komutuyla başlayabilirsin.

2. Klasörü Finder’da kalıcı bir yere taşı, örneğin **Documents**. Köprü bu klasördeki dosyaları kullanacağı için kurulumu tamamladıktan sonra klasörü orada tut.
3. Terminal’e `cd ` yaz. `cd`den sonra bir boşluk bırak. Finder’daki klasörü Terminal penceresine sürükle ve **Enter**’a bas. `ls` yazıp **Enter**’a bastığında `package.json` görünmeli.
4. Açıksa Codex ve Claude masaüstü uygulamalarını **⌘ + Q** ile kapat. Bu klasörde aşağıdaki komutları sırayla çalıştır. Bir komutta hata görürsen [sorun giderme](docs/SORUN-GIDERME.md) sayfasına geç.

   ```bash
   npm ci --ignore-scripts
   npm run check
   npm run setup
   ```

   `npm run check` iki hesap girişini kontrol eder. `npm run setup` iki yerel bağlantıyı ve Codex hook’larını kaydeder. Terminal’de **İki MCP kaydı ve iki Codex hook’u hazır** yazısını bekle. Bu adımlar inceleme kotası harcamaz.

## 4. Codex’te iki hook’u etkinleştir

Hook, Codex’in mesaj alınca veya cevap bitince çalıştırdığı yerel komuttur. Aşağıdaki masaüstü menü adları sürüme göre değişebilir.

1. Codex’i yeniden aç. **Review hooks** uyarısına tıkla veya **Settings → Hooks** bölümünü aç. Terminal’de Codex kullanıyorsan `codex` komutuyla başlatıp `/hooks` yaz.
2. **UserPromptSubmit** ve **Stop** altında, az önce indirdiğin klasörün içindeki `codex-to-claude/hook.mjs` dosyasını çalıştıran iki komutu bul. Yolu kontrol et ve Codex’in kendi ekranında ikisine de **Trust** ver.
3. İkisi de **Enabled** veya güvenilir görünüyorsa yeni bir yerel Codex sohbeti aç. `UserPromptSubmit` görev kimliklerini hazırlar. `Stop` teslim metnini ve varsa dosya özetlerini inceleme sonucuyla eşleştirir.
4. Claude Code için Terminal’de yeni bir `claude` oturumu başlat ve `/mcp` yaz. Listede **claude-codex-koprusu** görünmeli. Claude Code’u Terminal’den açmak için `npm run claude:cli` de kullanabilirsin. [Codex hook belgeleri](https://learn.chatgpt.com/docs/hooks) · [Claude Code MCP belgeleri](https://code.claude.com/docs/en/mcp)

## 5. İki yönü ayrı ayrı dene

### A. Codex’i aç, Claude incelesin

Yeni bir **yerel Codex** sohbetine şunu yapıştır.

> Bu kurulum denemesinde yalnızca şu sentetik taslağı kullan: “2 + 2 = 5”. Dosya veya sohbet geçmişi kullanma. Mevcut UserPromptSubmit bağlamındaki görev kimlikleriyle claude_incele aracına önce hatalı taslağı gönder. claude_sonuc ile aynı job_id sonucunu bekle. Claude hatayı bulursa 4 olarak düzelt ve aynı görevde yeniden incelet. Sonunda tamamlanan tur sayısını ve sonucu söyle.

Araç onayı çıkarsa gönderilecek örnek metni kontrol edip onayla. `claude_sonuc` için **completed** durumu ve ilk turda hatayı açıklayan **revise** kararı, Claude’un gerçekten çalıştığını gösterir. Düzeltilen taslak için **ready** alırsan ikinci inceleme de tamamlanmıştır. Yalnızca **running** görüyorsan bekle.

### B. Claude Code’u aç, Codex incelesin

Yeni bir **Claude Code** sohbetine şunu yapıştır.

> Yalnızca şu sentetik taslağı kullan: “Bir haftada 8 gün vardır.” Bunu değiştirmeden codex_incele aracına gönder. codex_sonuc ile aynı job_id sonucunu bekle. Codex hatayı bulursa 7 olarak düzelt, aynı workflow_id ile yeniden incelet ve tamamlanan tur sayısını bildir. Dosya veya sohbet geçmişi kullanma.

Araç onayı çıkarsa örnek metni kontrol edip onayla. `codex_sonuc` için **completed** durumu ve ilk turda hatayı açıklayan **revise** kararı, Codex’in gerçekten çalıştığını gösterir. Düzeltilen taslak için **ready** alırsan ikinci inceleme de tamamlanmıştır. **failed** veya **cancelled** görürsen [sorun giderme](docs/SORUN-GIDERME.md) sayfasına bak.

## Her gün nasıl kullanacağız?

- **Codex’te** işini normal şekilde yaz. Yeni yerel görevde hook, Codex’e teslimden önce inceleme akışını hatırlatır. Bir iş için gönderim izni yoksa mesajına `[inceleme-yok]` ile başla.
- **Claude Code’da** mesajına “Önce işi hazırla, sonra Codex’e incelet. Haklı bulduğun düzeltmeleri uygula ve sonucu söyle.” cümlesini ekle. Her yerel Claude Code görevinde bunu uygulamak istersen [isteğe bağlı varsayılan talimatı](docs/GUNLUK-KULLANIM.md) ekle.
- İncelemeye yalnız görevin hedefini, ilgili metni veya diff’i ve mevcut test sonuçlarını gönder. Parolaları, erişim anahtarlarını, müşteri bilgilerini ve gereksiz kişisel verileri çıkar. Denetçi yalnız gönderilen içeriği görür. İnceleme test veya canlı doğrulama yerine geçmez.

## Sorun giderme, kaldırma ve yerel testler

- [Sık hatalar, güncelleme ve kaldırma](docs/SORUN-GIDERME.md)
- [Takımın kullanabileceği örnek istemler ve veri akışı](docs/GUNLUK-KULLANIM.md)
- [Claude Desktop Chat kurulumu](docs/CLAUDE-DESKTOP.md)

`npm test` iki yönün yerel davranışını ve ayar dosyası birleştirmelerini sınar. Node.js 24.13.1, Codex CLI 0.160.0 ve Claude Code 2.1.330 ile çalışıldı. Yerel CLI kurulumu ve inceleme araçları canlı sınandı. Codex’in masaüstü hook onay ekranı ve Claude Desktop Chat kurulumu uygulama içinde denenmedi. Kendi Mac’inde kurulumu doğrulamak için yukarıdaki iki sentetik konuşmayı tamamla.
