# Sanal Arşiv

Kişi kayıtlarının ve bunlara ait belge fotoğraflarının tutulduğu, rol tabanlı yetkilendirmeye sahip web tabanlı arşiv sistemi.

Masaüstü tarayıcılarda ve mobil cihazlarda (iOS / Android) çalışır. Kurulum yalnızca Node.js gerektirir; ek bir veritabanı sunucusu ya da derleme aracı kurulmasına gerek yoktur.

---

## İçindekiler

- [Özellikler](#özellikler)
- [Gereksinimler](#gereksinimler)
- [Kurulum](#kurulum)
- [Çalıştırma](#çalıştırma)
- [Kullanıcılar ve Yetkilendirme](#kullanıcılar-ve-yetkilendirme)
- [Kullanım](#kullanım)
- [Dışa Aktarma](#dışa-aktarma)
- [İçe Aktarma](#içe-aktarma)
- [Mobil Kullanım](#mobil-kullanım)
- [Veri Saklama ve Yedekleme](#veri-saklama-ve-yedekleme)
- [Proje Yapısı](#proje-yapısı)
- [Teknik Notlar](#teknik-notlar)
- [Bakım Betikleri](#bakım-betikleri)

---

## Özellikler

**Arşiv görünümü**

- Tüm kayıtların tablo halinde listelenmesi, sütun başlıklarından Türkçe alfabetik sıralama
- Serbest metin araması (ID, TC, isim, departman, açıklama) ile departman, tarih aralığı, fotoğraf, aktiflik ve imzalı evrak filtreleri
- Satıra tıklandığında satırın genişleyerek kişinin tüm bilgilerini ve fotoğraf galerisini göstermesi
- Aktiflik (Aktif / Pasif) ve imzalı evrak (Var / Yok) durumlarının tablo üzerinden tek tıkla değiştirilmesi
- Kayıt bazında yazdırılabilir özet penceresi

**Kayıt yönetimi**

- ID, TC Kimlik No, isim-soyisim, departman, açıklama ve durum alanlarıyla kayıt oluşturma
- ID benzersizliğinin anlık denetimi ve yıl bazlı otomatik ID üretimi
- TC Kimlik No'nun resmî algoritmayla doğrulanması (doğrulamadan geçmeyen numaralar uyarı verir, kaydı engellemez)
- Kişi başına birden fazla fotoğraf yükleme; fotoğrafları değiştirme, silme, sıralama ve kapak fotoğrafı belirleme

**Yetkilendirme ve denetim**

- Üç kademeli rol yapısı: yönetici, editör, görüntüleyici
- Yönetim panelinden kullanıcı ekleme, rol değiştirme, parola sıfırlama, hesap pasifleştirme
- Her kaydın son güncelleme tarihinin tüm kullanıcılara, güncellemeyi yapan kullanıcının yalnızca yöneticilere gösterilmesi

**Veri aktarımı**

- CSV, Excel (XLSX), PDF ve JSON biçimlerinde dışa aktarma
- Dışa aktarılacak kayıtların değere göre süzülmesi ve sütunların tek tek seçilmesi
- CSV, Excel ve JSON dosyalarından toplu kayıt aktarımı; önizleme ve doğrulama adımıyla

---

## Gereksinimler

| Bileşen | Sürüm | Not |
|---|---|---|
| Node.js | 22 veya üzeri | Yerleşik `node:sqlite` modülü için zorunludur |
| İşletim sistemi | Windows, macOS, Linux | Platform bağımsızdır |
| Tarayıcı | Güncel Chrome, Edge, Firefox veya Safari | Mobil tarayıcılar dahil |

Ayrıca bir veritabanı sunucusu kurulmasına gerek yoktur. Excel ve PDF kütüphaneleri proje içinde yerel olarak sunulduğundan, uygulama çalışırken internet bağlantısı gerekmez.

Node.js sürümünüzü kontrol etmek için:

```
node --version
```

---

## Kurulum

```bash
git clone https://github.com/TanwrAslan/sanal-arsiv.git
cd sanal-arsiv
npm install
```

`npm install` komutu iki paketi indirir:

| Paket | Görevi |
|---|---|
| express | HTTP sunucusu ve yönlendirme |
| multer | Fotoğraf yüklemelerinin işlenmesi |

---

## Çalıştırma

```bash
npm start
```

Sunucu başladıktan sonra tarayıcıdan `http://localhost:3000` adresine gidin.

Windows kullanıcıları `baslat.bat` dosyasına çift tıklayarak da başlatabilir. Bu dosya Node.js kurulumunu denetler, eksik modülleri indirir, sunucuyu başlatır ve tarayıcıyı açar.

**Farklı port kullanma**

```bash
# Windows
set PORT=8080 && npm start

# macOS / Linux
PORT=8080 npm start
```

**Fotoğraf boyut sınırını değiştirme** (varsayılan 50 MB)

```bash
set MAX_PHOTO_MB=100 && npm start
```

---

## Kullanıcılar ve Yetkilendirme

İlk çalıştırmada varsayılan yönetici hesabı oluşturulur:

| Kullanıcı adı | Parola |
|---|---|
| admin | arsiv2026 |

İlk girişten sonra sağ üst köşedeki anahtar simgesinden parolanın değiştirilmesi önerilir.

### Roller

| Yetki | Yönetici | Editör | Görüntüleyici |
|---|:---:|:---:|:---:|
| Kayıtları görüntüleme | Evet | Evet | Evet |
| Dışa aktarma | Evet | Evet | Evet |
| Kayıt ekleme, düzenleme, silme | Evet | Evet | Hayır |
| Fotoğraf yükleme ve yönetme | Evet | Evet | Hayır |
| İçe aktarma | Evet | Evet | Hayır |
| Kullanıcı yönetimi | Evet | Hayır | Hayır |
| Son güncelleyen bilgisini görme | Evet | Hayır | Hayır |

### Denetim bilgisi

Her kaydın **son güncelleme tarihi** tüm kullanıcılara gösterilir. **Güncellemeyi yapan kullanıcının kimliği** yalnızca yöneticilere gösterilir; bu alan yönetici olmayan hesaplara gönderilen sunucu yanıtından tamamen çıkarılır. Dolayısıyla arayüz üzerinden gizlemenin ötesinde, API doğrudan çağrılsa dahi erişilemez.

Fotoğraf ekleme, değiştirme, silme ve sıralama işlemleri de kaydın güncelleme damgasını tazeler.

### Hesap güvenliği kuralları

- Sistemde her zaman en az bir etkin yönetici bulunmalıdır
- Kullanıcılar kendi hesaplarını silemez veya pasifleştiremez
- Rol değişikliği ya da parola sıfırlaması, ilgili kullanıcının açık oturumlarını sonlandırır
- Oturumlar sekiz saatlik hareketsizlik sonunda sona erer

---

## Kullanım

### Arşiv

Kayıtlar tablo halinde listelenir. Filtre çubuğundan arama yapılabilir, departman, tarih aralığı, fotoğraf durumu, aktiflik ve imzalı evrak durumuna göre süzülebilir. Arama Türkçe karakterlere duyarlıdır; `IŞIK`, `ışık` ve `Işık` aynı sonucu verir.

Bir satıra tıklandığında satır genişler ve kişinin tüm alanları, denetim bilgileri ve fotoğraf galerisi görüntülenir. Genişletilen kayıt tek başına dışa aktarılabilir; PDF çıktısına fotoğraflar da gömülür.

### Durum alanları

İki durum alanı tablo üzerinde yeşil ve kırmızı rozetlerle gösterilir:

- **Aktiflik**: Aktif / Pasif
- **İmzalı Evrak**: Var / Yok

Yetkili kullanıcılar rozete tıklayarak durumu anında değiştirebilir. Değişiklik, kaydın güncelleme tarihine ve güncelleyen bilgisine yansır.

### Kişi ekleme

Kayıt bilgileri girildikten sonra sürükle-bırak veya dosya seçici ile bir veya birden fazla fotoğraf eklenir. Kaydetme sonrasında kullanıcıya kayıt özetini yeni pencerede görüntüleme seçeneği sunulur.

Kabul edilen görsel biçimleri: JPG, PNG, WEBP, GIF, BMP, TIFF, HEIC, HEIF, AVIF. Güvenlik gerekçesiyle SVG dosyaları kabul edilmez.

Yükleme sırasında kabul edilmeyen dosyalar sessizce atlanmaz; her dosya nedeni ile birlikte kullanıcıya raporlanır ve bir dosyanın reddedilmesi diğerlerinin yüklenmesini engellemez.

### Fotoğraf yönetimi

Kayıt detayındaki fotoğraf yönetimi penceresinden mevcut bir fotoğraf başka bir dosyayla değiştirilebilir (sırası ve kimliği korunur), silinebilir, sıralaması değiştirilebilir veya kapak fotoğrafı olarak belirlenebilir. Tüm değişiklikler anında kaydedilir.

### Kısayollar

| Kısayol | İşlev |
|---|---|
| Ctrl + K | Arama kutusuna odaklan |
| Ctrl + N | Yeni kişi ekleme ekranı |

---

## Dışa Aktarma

Dışa aktarma penceresinde üç seçim birlikte yapılır.

**1. Hangi kayıtlar**

Aktarım, arşiv ekranında görünen kayıtlar üzerinden başlar. Pencere içinde ayrıca değere göre süzme yapılabilir:

- Metin araması ve aramanın yapılacağı sütun (tüm alanlar, isim, ID, TC, departman, açıklama)
- Aktiflik durumu
- İmzalı evrak durumu
- Departman

Seçimler değiştikçe kaç kaydın aktarılacağı canlı olarak gösterilir. Filtreler birlikte çalışır.

**2. Hangi sütunlar**

Sütunlar tek tek seçilebileceği gibi hazır kümeler de kullanılabilir: tüm sütunlar, temel bilgiler, sadece isimler, isim ve durum. Yapılan seçim sonraki kullanım için hatırlanır.

**3. Hangi biçim**

| Biçim | Açıklama |
|---|---|
| CSV | UTF-8 BOM ve noktalı virgül ayırıcı; Türkçe Excel ile uyumlu |
| XLSX | Otomatik filtre ve sütun genişlikleri ayarlı Excel çalışma kitabı |
| PDF | Gömülü Roboto fontu ile Türkçe karakter destekli; sütun sayısına göre dikey veya yatay sayfa |
| JSON | Seçilen alanları içeren yapılandırılmış veri |

Örnek kullanımlar:

- Yalnızca pasif kayıtların isim ve durum bilgisi: aktiflik filtresini "Sadece pasif", sütun kümesini "İsim + durum" seçin
- İsminde belirli bir sözcük geçen kayıtlar: arama kutusuna sözcüğü yazıp arama alanını "İsim-Soyisim" olarak belirleyin

Uygulanan filtreler PDF çıktısının başlık bölümüne de yazılır.

---

## İçe Aktarma

CSV, XLSX ve JSON dosyalarından toplu kayıt aktarımı yapılabilir. Dosyanın ilk satırı başlık satırı olmalıdır. Sütun başlıkları büyük-küçük harf ve Türkçe karakter farkı gözetilmeden eşleştirilir.

| Alan | Kabul edilen başlıklar | Zorunlu |
|---|---|:---:|
| ID | ID, Sicil No, Kayıt No, No | Evet |
| TC Kimlik No | TC, TC Kimlik No, TCKN, Kimlik No | Evet |
| İsim-Soyisim | İsim-Soyisim, Ad Soyad, Adı Soyadı, Name | Evet |
| Departman | Departman, Bölüm, Birim, Department | Hayır |
| Aktiflik | Aktiflik, Aktif, Durum | Hayır |
| İmzalı Evrak | İmzalı Evrak, İmzalı, Evrak | Hayır |
| Açıklama | Açıklama, Not, Notlar, Description | Hayır |

Durum alanları için `Aktif` / `Pasif`, `Var` / `Yok`, `Evet` / `Hayır` ve `1` / `0` değerleri kabul edilir.

Aktarım öncesinde önizleme ekranı gösterilir; geçerli ve hatalı satırlar ayrı ayrı listelenir, hatalı satırlar aktarılmaz. Aynı ID'ye sahip mevcut bir kayıt bulunduğunda atlama veya güncelleme seçeneği sunulur.

Durum sütunları dosyada yer almıyorsa yeni kayıtlar "Aktif / evrak Yok" olarak eklenir; mevcut kayıtlar güncellenirken bu alanların eldeki değerleri korunur.

Kök dizindeki `ornek-sablon.csv` dosyası şablon olarak kullanılabilir.

---

## Mobil Kullanım

Arayüz telefon ve tablet ekranlarına uyarlanır:

- Tablo, her kaydın kendi kartında görüntülendiği kart düzenine geçer
- Filtre paneli tek düğmeyle açılıp kapanır
- Fotoğraf eklerken kamera veya galeri seçeneği sunulur; iOS cihazların ürettiği HEIC dosyaları doğrudan kabul edilir
- Tüm etkileşim öğeleri dokunmatik kullanım için en az 44 piksel yüksekliğindedir
- iOS'ta form odaklanmasında istenmeyen yakınlaştırma engellenir
- Çentikli ekranlar ve gezinme çubukları için güvenli alan boşlukları uygulanır
- Tarayıcının "Ana ekrana ekle" seçeneğiyle tam ekran uygulama gibi kullanılabilir

Yerel ağdaki mobil cihazlardan erişim için sunucunun çalıştığı bilgisayarın IP adresi kullanılır:

```
http://192.168.1.25:3000
```

IP adresi Windows'ta `ipconfig`, macOS ve Linux'ta `ifconfig` veya `ip addr` komutuyla öğrenilebilir. Her iki cihazın aynı ağda bulunması gerekir.

---

## Veri Saklama ve Yedekleme

Tüm veriler proje kökündeki `data` klasöründe tutulur:

```
data/
  arsiv.db          SQLite veritabanı (kayıtlar, kullanıcılar, fotoğraf üstverisi)
  uploads/          Yüklenen fotoğraf dosyaları, kişi ID'sine göre klasörlenmiş
```

Yedek almak için `data` klasörünün tamamını kopyalamak yeterlidir. Geri yükleme, sunucu kapalıyken klasörün eski sürümüyle değiştirilmesi şeklinde yapılır.

`data` klasörü sürüm kontrolüne dahil edilmez.

---

## Proje Yapısı

```
sanal-arsiv/
  server/
    index.js            HTTP sunucusu, API uç noktaları, yetki denetimleri
    db.js               Veritabanı erişim katmanı (tüm SQL bu dosyadadır)
    auth.js             Kimlik doğrulama, oturum yönetimi, rol kontrolü
    validate.js         Girdi normalleştirme ve doğrulama

  public/
    index.html          Uygulama arayüzü
    summary.html        Yazdırılabilir kayıt özeti penceresi
    css/style.css       Görsel tasarım ve mobil uyarlamalar
    js/
      app.js            Uygulama başlangıcı, oturum ve sekme yönetimi
      api.js            Sunucu iletişimi ve oturum durumu
      archive.js        Arşiv tablosu, filtreler, detay paneli
      addperson.js      Kayıt oluşturma ekranı
      photos.js         Fotoğraf ekleme, yükleme ve yönetim penceresi
      exporters.js      CSV, XLSX, PDF ve JSON dışa aktarımı
      importer.js       Dosya ayrıştırma ve toplu içe aktarım
      admin.js          Kullanıcı yönetimi paneli
      summary.js        Özet penceresinin açılması
      util.js           Ortak yardımcı işlevler
    vendor/             SheetJS ve pdfmake kütüphaneleri

  scripts/
    verileri-sifirla.js Arşivi başlangıç durumuna döndüren bakım betiği

  data/                 Veritabanı ve yüklenen dosyalar (sürüm kontrolü dışında)
  baslat.bat            Windows için tek tıkla başlatma dosyası
  ornek-sablon.csv      İçe aktarma şablonu
```

---

## Teknik Notlar

**Sunucu tarafı**

Node.js ve Express üzerine kuruludur. Veri saklama için Node.js 22 ile birlikte gelen yerleşik `node:sqlite` modülü kullanılır; bu sayede harici bir veritabanı sunucusuna veya yerel derleme gerektiren bir sürücüye ihtiyaç duyulmaz.

Tüm SQL ifadeleri `server/db.js` dosyasında toplanmıştır. PostgreSQL veya MySQL'e geçiş gerektiğinde yalnızca bu dosyanın uyarlanması yeterlidir.

**İstemci tarafı**

Arayüz, çerçeve bağımlılığı olmayan saf JavaScript ile yazılmıştır ve derleme adımı gerektirmez. Excel çıktıları için SheetJS, PDF çıktıları için pdfmake kullanılır. Her iki kütüphane de proje içinden sunulur.

PDF çıktılarında Türkçe karakterlerin doğru görüntülenmesi için pdfmake'in gömülü Roboto fontu kullanılır; fontun ilgili karakterleri kapsadığı doğrulanmıştır.

**Güvenlik**

- Parolalar scrypt algoritmasıyla, kullanıcıya özel salt değeriyle saklanır
- Oturum kimlikleri HttpOnly çerezlerde taşınır ve sunucu tarafında saklanır
- Yetki denetimleri sunucu tarafında zorunlu kılınır; arayüzdeki gizlemeler yalnızca kullanım kolaylığı içindir
- Yüklenen dosyalar oturum denetimi olmadan sunulmaz
- Dosya adları sunucu tarafında yeniden üretilir, dizin geçişi girişimleri engellenir
- Betik çalıştırabilen görsel biçimleri (SVG) kabul edilmez

**Yerelleştirme**

Arama ve sıralama işlemlerinde Türkçe alfabe kuralları uygulanır. SQLite'ın ASCII tabanlı karşılaştırma işlevleri yerine, noktalı ve noktasız `i` ayrımını doğru ele alan yerelleştirilmiş karşılaştırma kullanılır.

---

## Bakım Betikleri

**Arşivi sıfırlama**

Tüm kayıtları, fotoğrafları ve yönetici dışındaki kullanıcıları siler; yönetici parolasını varsayılana döndürür. Sunucu kapalıyken çalıştırılmalıdır.

```bash
node scripts/verileri-sifirla.js
```

Onay istemeden çalıştırmak için `--evet` parametresi eklenebilir.

---

## Lisans

Bu proje eğitim amacıyla geliştirilmiştir.
