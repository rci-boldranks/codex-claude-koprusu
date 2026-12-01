# Claude Desktop Chat kurulumu

Bu sayfa Mac’teki Claude uygulamasının normal **Chat** ekranında Codex’e inceleme göndermek isteyenler için. Önce [ana rehberdeki](../README.md) hesap ve klasör adımlarını tamamla. Menü adları uygulama sürümüne göre değişebilir. Bu ek yol için ayar birleştirme testi çalıştırıldı. Claude Desktop’ın ekran adımlarını kendi Mac’inde aşağıdaki denemeyle doğrula. Ekip yönetimi yerel MCP sunucularını kısıtlıyorsa kurumunun onaylı yolu için yöneticine danış.

1. Claude Desktop’ı **⌘ + Q** ile tamamen kapat.
2. Köprü klasöründe Terminal’den aşağıdaki komutu çalıştır.

   ```bash
   npm run setup -- desktop
   ```

3. **Claude Desktop kaydı eklendi** yazısını gör. Komut, yalnız bu bağlantının kaydını Claude Desktop’ın yerel MCP ayar dosyasına ekler.
4. Claude Desktop’ı yeniden aç. Yeni bir **Chat** aç. Mesaj kutusundaki **+ → Connectors** bölümünden **claude-codex-koprusu** kaydını bul. Görünmüyorsa **Settings → Desktop app → Manage** altında yerel MCP sunucularına bak. Eski arayüzde **Settings → Developer** bölümünde bağlantı durumu gösterilebilir.
5. İlk mesaja “`codex_durum` aracını çağır ve ChatGPT girişinin doğrulanıp doğrulanmadığını söyle.” yaz. Bu mesaj model incelemesi başlatmaz. Sonra [ana rehberdeki B denemesini](../README.md#b-claude-codeu-aç-codex-incelesin) aynı Chat ekranında yap.

Masaüstü yolu, `~/Library/Application Support/Claude/claude_desktop_config.json` üzerinden çalışır. Bu yüzeyde güncel bağlantıyı görmek için yeni yerel sohbet başlat. Aynı köprünün eski bir uzantısı da görünüyorsa testten önce **Connectors** içinde kullanacağın tek kaydı etkin tut. [Claude Desktop belgeleri](https://support.claude.com/en/articles/10949351-getting-started-with-local-mcp-servers-on-claude-desktop) · [Yerel MCP ayar dosyası](https://modelcontextprotocol.io/docs/develop/connect-local-servers)

## Kaldırma

Claude Desktop’ı tamamen kapat. Köprü klasöründe `npm run remove -- desktop` çalıştır. Yeniden açtıktan sonra köprünün **Connectors** listesinden kalktığını kontrol et.
