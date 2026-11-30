# heň.

Windows için çevrimdışı bir müzik oynatıcı. Varsayılan dil Türkmençedir; ayarlardan Türkçe, Rusça ve İngilizce ile açık veya koyu tema seçilebilir.

## Gereksinimler

- Windows 10 veya 11, 64 bit.
- Geliştirme ve paketleme için Node.js 22.12 veya üzeri ve npm.
- İlk `npm install` sırasında bağımlılıkların indirilmesi için internet. Oluşturulan kurucu ve uygulama çevrimdışı çalışır.

## Çalıştırma ve test

Proje klasöründe PowerShell veya Komut İstemi açın:

```bash
npm install
npm run dev:desktop
```

İlk açılışta kısa, yerel örnek sesler gösterilir. `Papka goş` ile bir veya birden fazla müzik klasörü seçildiğinde örnekler yerine kendi müziğiniz gösterilir. Alt klasörler de taranır. Müzik dosyaları değiştirilmez veya bir sunucuya gönderilmez.

```bash
npm run test
npm run typecheck
npm run build
```

İlk komut birim testlerini, ikincisi TypeScript denetimini, üçüncüsü web arayüzü derlemesini çalıştırır. Electron derlemesi için `npm run build:desktop` kullanılabilir.

Arayüzün otomatik tarayıcı testi için bir kez `npx playwright install chromium`, ardından `node tests/ui-smoke.mjs` çalıştırılabilir.

Windows üzerinde kurucu oluşturmak için:

```bash
npm run dist:win
```

Kurucu `release/Hen-1.0.0-Setup.exe` yoluna yazılır. Dijital imza sertifikası yapılandırılmadığı için Windows SmartScreen uyarı gösterebilir.

## Kullanım

- Sol menüden favoriler, son çalınanlar ve listeler açılır. Liste satırlarındaki menüden şarkılar listeye veya kuyruğa eklenir.
- Liste ve kuyruk sıralaması sürükleme tutamaklarıyla değiştirilebilir.
- Boşluk oynatır veya duraklatır. Sol/sağ oklar beş saniye sarar, yukarı/aşağı oklar sesi değiştirir. Metin alanında yazarken kısayollar devre dışıdır.
- Son şarkı, konum, ses, kuyruk, listeler, tema ve dil yerel SQLite veritabanında tutulur. Açılışta şarkı kaldığı yerde duraklatılmış olarak yüklenir.
- Ayarlardaki Telegram bağlantısı yalnızca kullanıcı tıkladığında sistem tarayıcısını açar; Telegram için internet gerekir. Uygulamanın kendisi analitik veya otomatik güncelleme kullanmaz.

Tarayıcı önizlemesinde seçilen dosyalar yerel IndexedDB'de tutulur; gerçek masaüstü sürümünde orijinal dosyalar yerinde okunur. Ayarlardan klasör silmek müzik dosyalarını silmez.

## Yapı

- `src/`: React arayüzü, çeviriler ve oynatma etkileşimleri.
- `electron/`: güvenli IPC, SQLite, klasör tarayıcı ve yerel oynatma motoru.
- `resources/mpv/`: Windows için paketlenmiş mpv ve lisans bildirimleri.
- `src/assets/`: pakete gömülen görseller ve ikon. Örnek sesler kodla üretilir, ayrı ses dosyası yoktur.

Windows oynatıcısı mpv 0.41.0 kullanır. Sürüm, kaynak ve lisans bilgileri `resources/mpv/NOTICE.txt` dosyasındadır. Dağıtım yapmadan önce mpv, FFmpeg ve diğer bağımlılıkların ilgili lisans ve codec yükümlülüklerini inceleyin.
## Telefon sürümü (tek `index.html`)

```bash
npm run build
```

Çıktı yalnızca `dist/index.html` dosyasıdır (yaklaşık 1 MB). Aynı dosya derleme sonunda tek başına `phone/index.html` olarak da kopyalanır; sunucuya yüklenecek olan budur. Proje kökündeki `index.html` yalnızca derleme şablonudur, onu yüklemeyin. Görseller, yazı tipi, simgeler ve örnek sesler içine gömülüdür; başka dosya gerekmez.

- **Yayınlama:** Dosyayı sunucunuza (örneğin InfinityFree `htdocs` klasörüne) yükleyin ve HTTPS adresini telefonda açın. Chrome veya Safari'de "Ana ekrana ekle" ile uygulama gibi açılır. Dosyayı telefona kopyalayıp tarayıcıdan açmak da mümkündür.
- **Arayüz:** Dar ekranlarda alt menü, mini oynatıcı ve tam ekran oynatıcı kullanılır. Geri hareketi tam ekran oynatıcıyı kapatır. Kilit ekranı ve bildirim denetimleri tarayıcının medya oturumu üzerinden çalışır.
- **Müzik ekleme:** `Müzik ekle` ile seçilen dosyalar tarayıcının yerel veritabanına (IndexedDB) kopyalanır, bu yüzden telefonda depolama alanı kaplar. Orijinal dosyalara dokunulmaz. Ayarlardan kaynağı kaldırmak kopyaları siler.
- **Gizlilik:** Sayfa yüklendikten sonra hiçbir veri gönderilmez. Telegram bağlantısı yalnızca sizin dokunuşunuzla açılır.
- **Sınırlar:** Telefon tarayıcısı yalnızca kendi desteklediği formatları çalar. Örneğin iOS Safari bazı OGG dosyalarını çalamayabilir ve Apple Lossless (ALAC) tarayıcıda çalmaz. Bunlar Windows uygulamasında mpv ile çalınır.

Telefon testi: `npm run build`, ardından `node tests/mobile-smoke.mjs`.

## Android uygulaması (APK)

Hazır dosya: `apk/hen.apk` (yaklaşık 4 MB, Android 5.1 ve üzeri). Aynı tek sayfa uygulamanın içine gömülüdür, telefon arayüzüyle açılır.

- **Kurulum:** APK'yı telefona kopyalayıp açın. Android "bilinmeyen kaynaklardan yüklemeye izin ver" diye soracaktır. Dosya hata ayıklama anahtarıyla imzalıdır; Google Play'e yüklemek için ayrı bir yayın anahtarı gerekir.
- **Yeniden üretme:** Java 17 ve Android SDK (platform 34, build-tools 34.0.0) gerekir.

```bash
npm run android:sync
cd android
./gradlew assembleDebug        # Windows: gradlew.bat assembleDebug
```

Çıktı `android/app/build/outputs/apk/debug/app-debug.apk` yoluna yazılır. Dosyanın `android/local.properties` içindeki `sdk.dir` yolu kendi SDK klasörünüze göre değiştirilmelidir.

- Uygulama müzikleri `Müzik ekle` ile seçilen dosyalardan okur ve kendi alanında saklar. Telegram bağlantısı yalnızca dokunulunca telefonun tarayıcısında veya Telegram'da açılır.
- Android şablonunun varsayılanı olan internet izni açık bırakılmıştır; uygulama kendisi hiçbir veri göndermez.
- APK gerçek bir telefonda henüz denenmemiştir. Ekran kapalıyken çalmaya devam etme davranışı cihaza göre değişebilir.
