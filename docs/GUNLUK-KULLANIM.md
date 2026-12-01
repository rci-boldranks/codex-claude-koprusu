# Günlük kullanım

## Codex’te örnek mesaj

> Bu iş için ilk taslağı ve varsa test sonuçlarını hazırla. Yalnız ilgili ve paylaşımına izin verilen içeriği mevcut görev kimlikleriyle Claude’a incelet. Sonuç tamamlanınca haklı bulduğun düzeltmeleri yap. Nihai teslimde tamamlanan tur sayısını, düzeltmeleri ve varsa açık kalan konuları söyle.

## Claude Code’da örnek mesaj

> Bu işi önce sen hazırla. Kullanıcı hedefini, ilgili taslağı veya diff’i ve gerçek test sonuçlarını codex_incele ile Codex’e gönder. codex_sonuc ile aynı job_id bitene kadar bekle. Haklı bulduğun düzeltmeleri yap ve aynı workflow_id ile tekrar incelet. En fazla üç deneme yap. Sonunda tamamlanan tur sayısını ve varsa açık kalan konuları söyle.

## İşe göre kopyalanabilir örnekler

Aşağıdaki metinleri kendi görevinin sonuna ekle. Çalışmaya Codex’te başladıysan Claude’dan, Claude Code’da başladıysan Codex’ten inceleme iste.

### Kod veya PR hazırlığı

> Değişikliği yap ve ilgili testleri çalıştır. Kullanıcıdan gelen gereksinimi, küçük bir diff’i ve çalıştırdığın testlerin gerçek sonucunu denetçiye gönder. Özellikle mevcut çağıranların davranışını, hata durumunu ve testlerin kapsamadığı bir durumu kontrol ettir. Düzeltme yaparsan değişen kısmı yeniden incelet.

### Rapor veya analiz

> Raporu hazırla. Doğrudan kaynakla doğruladığın noktaları, varsayımlarını ve eksik bilgileri ayır. Denetçiye yalnız ilgili bölüm ve paylaşılabilir kaynak bilgisini ver. Sonuçların kaynakları aşıp aşmadığını ve belirsizliğin okuyucuya doğru aktarılıp aktarılmadığını kontrol ettir.

### Plan veya taslak

> Taslağı hazırla ve hedef kitleyi belirt. Denetçiye temel gereksinimleri, ilgili taslağı ve kullanıcının karar vermesi gereken açık noktaları ver. Eksik önkoşulları, çelişkileri ve okuyucunun yanlış anlayabileceği bölümleri kontrol ettir.

## Sonucu nasıl okuyacağım?

| Araç sonucu | Anlamı |
| --- | --- |
| `running` | İnceleme sürüyor. Sonuç aracını aynı `job_id` ile tekrar çağır. |
| `completed` ve `revise` | Denetçi düzeltme istedi. Haklı bulduğun noktaları düzelt ve aynı görevde tekrar incelet. |
| `completed` ve `ready` | Denetçi gönderilen sürümde açık önemli sorun görmedi. Çalıştırdığın testleri ayrıca belirt. |
| `failed`, `cancelled` veya `stale` | Geçerli bir inceleme sonucu yok. Hata, iptal veya güncel olmayan dosya durumu olarak bildir. |

Revizyon için Codex → Claude yönünde aynı `task_id`, Claude → Codex yönünde aynı `workflow_id` kullanılır. Her yeni incelemenin kendi `job_id` değeri vardır. `attempts` başlatılan denemeleri, `completed_rounds` tamamlanan geçerli sonuçları sayar.

Her iki yönde dört araç vardır. `claude_durum` ve `codex_durum` model çalıştırmadan giriş durumuna bakar. `*_incele` incelemeyi başlatır, `*_sonuc` sonucu getirir ve `*_iptal` çalışan incelemeyi kullanıcının isteğiyle durdurur.

Bir mesajı veya PR’ı inceletmek için metni ya da diff’i gönder. İnceleme akışı paylaşım, push, PR açma veya yayınlama yetkisini kendi başına vermez.

## Claude Code’da her görevde kullanmak (isteğe bağlı)

Yerel Claude Code görevlerinde bu isteği her seferinde yazmak yerine kullanıcı talimatı ekleyebilirsin.

1. Terminal’de `mkdir -p ~/.claude` ve ardından `nano ~/.claude/CLAUDE.md` çalıştır.
2. Var olan metni koru. Sonuna aşağıdaki bloğu ekle.
3. **Ctrl + O**, **Enter**, ardından **Ctrl + X** ile kaydet ve çık. Yeni bir Claude Code oturumu aç.

```markdown
## Codex incelemesi

Yerel Claude Code görevlerinde, paylaşımına izin verilen bir teslimi önce hazırla
ve teslimden önce claude-codex-koprusu ile Codex’e incelet. Kullanıcı izni veya
kurum politikası yeterli değilse gönderimi atla ve bunu bildir.
Yalnız mevcut görevin hedefini, ilgili metnini veya diff’ini ve gerçek test
sonuçlarını gönder. Kimlik bilgisi, sır veya gereksiz kişisel veri gönderme.
codex_sonuc ile aynı job_id üzerinden tamamlanan sonucu bekle. Haklı düzeltmeleri
uygula ve aynı workflow_id ile yeniden incelet. En fazla üç deneme yap.
Tamamlanan turları, başarısız denemeleri ve açık konuları ayrı bildir.
Bağımsız denetçi rolündeysen başka bir model çağırma.
```

## Veriler nereden geçer?

- Codex → Claude yönünde seçilen metin Anthropic’e, Claude → Codex yönünde OpenAI’ye gider. Kendi hesabının ve kurumunun veri ayarları geçerlidir.
- Dosyayı inceletmek için ilgili içeriği istek metnine ekle. Codex → Claude tarafındaki `artifact_paths` ile yalnızca yerel dosya değişikliği kontrol edilir. Dosyalar ve görüntüler bu yolla sağlayıcıya yüklenmez.
- Köprü denetçileri geçici çalışma klasörlerinde başlatır ve çocuk süreçteki araçları, kişisel ayarları ve iç içe inceleme akışını kısıtlar. Codex → Claude yönünde yerel durumda görev kimlikleri, dosya yolları ve özetleri, sonuçlar ve sayaçlar bulunur. Köprü gönderilen taslağı bu durum dosyalarına yazmaz. Claude → Codex sonuçları oturum belleğinde tutulur ve geçici çıktı dosyası işlem sonunda temizlenir.
- İki yön de bazı sık görülen sır kalıplarını engeller. Parola, token, müşteri verisi ve hassas metni gönderimden önce kendin çıkar. İşin başka sağlayıcıya aktarılmasına izin verilmiyorsa Codex mesajına `[inceleme-yok]` ile başla. Claude tarafında inceleme isteme ve varsa varsayılan kural için bu görevde aktarım izni olmadığını belirt.
- Üç denemeden sonra açık kalan konuları son teslimde belirt. Gönderilen metin, test kanıtı ve varsa canlı doğrulama ayrı ayrı değerlendirilmeli.
