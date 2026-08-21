# AU VPN Kullanıcıları

Kişi kayıtlarının ve bunlara ait belge fotoğraflarının tutulduğu, rol tabanlı yetkilendirmeye sahip web tabanlı arşiv sistemi.

Masaüstü tarayıcılarda ve mobil cihazlarda (iOS / Android) çalışır. Kurulum yalnızca Node.js gerektirir; ek bir veritabanı sunucusu ya da derleme aracı kurulmasına gerek yoktur.

---

## İçindekiler

- [Özellikler](#özellikler)
- [Gereksinimler](#gereksinimler)
- [Kurulum](#kurulum)
- [Çalıştırma](#çalıştırma)
- [Sunucuya Kurulum](#sunucuya-kurulum)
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
- **TC Kimlik No'nun KVKK'ya uygun maskeli gösterimi** (`123******01`); tam numara 👁 düğmesiyle geçici olarak açılır, düzenleme penceresinde her zaman tam görünür
- Kayıt bazında yazdırılabilir özet penceresi

**Görünüm**

- **Açık, koyu ve sistem teması** seçimi; seçici sayfanın en üstünde yer alır
- Seçim tarayıcıda saklanır, tüm sayfa ve sekmelerde geçerlidir
- "Sistem" seçiliyken işletim sisteminin teması anında takip edilir
- Üst soldaki başlığa tıklandığında ana sayfaya (arşiv listesi) dönülür

**Kayıt yönetimi**

- ID, TC Kimlik No, isim-soyisim, departman, açıklama ve durum alanlarıyla kayıt oluşturma
- ID benzersizliğinin anlık denetimi ve yıl bazlı otomatik ID üretimi
- **TC Kimlik No'nun resmî algoritmayla doğrulanması: doğrulamadan geçmeyen numaralarla kayıt açılamaz ve güncellenemez** (hem arayüzde hem sunucuda uygulanır)
- İçe aktarmada bu kural gevşetilir: eski kayıtlar taşınabilsin diye doğrulamadan geçmeyen numaralar aktarılır, arşiv listesinde sarı ⚠ ile işaretlenir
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
| Node.js | 22.13 veya üzeri | Yerleşik `node:sqlite` modülü için zorunludur |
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

### Ortam değişkenleri

| Değişken | Varsayılan | Açıklama |
|---|---|---|
| `PORT` | `3000` | Dinlenecek port |
| `HOST` | `0.0.0.0` | Dinlenecek adres. Yalnızca yerel erişim için `127.0.0.1` |
| `MAX_PHOTO_MB` | `50` | Dosya başına fotoğraf boyut sınırı |
| `TRUST_PROXY` | — | Ters vekil (nginx/Apache) arkasındaysa `1` yapın |
| `SECURE_COOKIE` | — | HTTPS üzerinden sunuluyorsa `1` yapın; oturum çerezi yalnızca güvenli bağlantıda gönderilir |
| `ADMIN_USERNAME` | `admin` | İlk kurulumda oluşturulacak yönetici adı |
| `ADMIN_PASSWORD` | `arsiv2026` | İlk kurulumda oluşturulacak yönetici parolası |

`ADMIN_*` değişkenleri yalnızca **ilk kurulumda** (kullanıcı tablosu boşken) kullanılır; sonrasında parola arayüzden değiştirilir.

---

## Sunucuya Kurulum

Uygulama tek bir Node.js süreci olarak çalışır; ayrı bir veritabanı sunucusu gerekmez.

### 1. Dosyaları kopyalayın ve bağımlılıkları kurun

```bash
git clone https://github.com/TanwrAslan/sanal-arsiv.git /opt/au-vpn
cd /opt/au-vpn
npm ci --omit=dev
```

### 2. systemd servisi (Linux)

`/etc/systemd/system/au-vpn.service`:

```ini
[Unit]
Description=AU VPN Kullanicilari
After=network.target

[Service]
Type=simple
User=www-data
WorkingDirectory=/opt/au-vpn
ExecStart=/usr/bin/node server/index.js
Environment=PORT=3000
Environment=HOST=127.0.0.1
Environment=TRUST_PROXY=1
Environment=SECURE_COOKIE=1
Restart=always
RestartSec=5

[Install]
WantedBy=multi-user.target
```

```bash
sudo systemctl daemon-reload
sudo systemctl enable --now au-vpn
sudo systemctl status au-vpn
```

`data/` klasörü servis kullanıcısı (`www-data`) tarafından yazılabilir olmalıdır:

```bash
sudo chown -R www-data:www-data /opt/au-vpn/data
```

### 3. nginx ters vekil ve HTTPS

```nginx
server {
    listen 443 ssl;
    server_name arsiv.ornek.com;

    ssl_certificate     /etc/letsencrypt/live/arsiv.ornek.com/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/arsiv.ornek.com/privkey.pem;

    # Fotoğraf yüklemeleri için gövde sınırı (MAX_PHOTO_MB × 4'ten büyük olmalı)
    client_max_body_size 250M;

    location / {
        proxy_pass http://127.0.0.1:3000;
        proxy_set_header Host              $host;
        proxy_set_header X-Real-IP         $remote_addr;
        proxy_set_header X-Forwarded-For   $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_read_timeout 300s;
    }
}
```

HTTPS kullanıyorsanız `SECURE_COOKIE=1` ve `TRUST_PROXY=1` ayarlarını **mutlaka** verin; aksi hâlde oturum çerezi güvensiz bağlantıda da gönderilir.

### 4. Windows Server

`baslat.bat` elle çalıştırılabilir. Servis olarak çalıştırmak için [NSSM](https://nssm.cc) kullanılabilir:

```
nssm install AUVPN "C:\Program Files\nodejs\node.exe" "C:\au-vpn\server\index.js"
nssm set AUVPN AppDirectory C:\au-vpn
nssm set AUVPN AppEnvironmentExtra PORT=3000
nssm start AUVPN
```

### 5. Kurulum sonrası kontrol listesi

- [ ] `admin` hesabının varsayılan parolası (`arsiv2026`) değiştirildi
- [ ] `data/` klasörü düzenli olarak yedekleniyor
- [ ] HTTPS etkin ve `SECURE_COOKIE=1` verildi
- [ ] Sunucu yalnızca `127.0.0.1` dinliyor, dışarıya nginx açıyor
- [ ] `node --version` çıktısı 22.13 veya üzeri

### Sık karşılaşılan sorunlar

| Belirti | Sebep ve çözüm |
|---|---|
| `[X] Node.js 22.13 veya daha yenisi gerekli` | Node sürümü eski. `nvm install 22` ya da nodejs.org'dan güncel LTS. |
| `[X] 3000 portu kullanımda` | Başka bir süreç aynı portu dinliyor. `PORT=3001` verin veya süreci durdurun. |
| `ExperimentalWarning: SQLite is an experimental feature` | Zararsız bir Node uyarısıdır; uygulama normal çalışır. |
| Girişten sonra hemen çıkış oluyor | HTTPS arkasında `SECURE_COOKIE=1` verilmemiş ya da HTTP üzerinden `SECURE_COOKIE=1` verilmiş olabilir. |
| Fotoğraf yüklenmiyor, 413 hatası | nginx `client_max_body_size` değeri küçük. |
| `SQLITE_CANTOPEN` / yazma hatası | `data/` klasöründe yazma izni yok. Sahipliği servis kullanıcısına verin. |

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
| Kayıt Tarihi | Kayıt Tarihi, Tarih, Created At | Hayır |

Durum alanları için `Aktif` / `Pasif`, `Var` / `Yok`, `Evet` / `Hayır` ve `1` / `0` değerleri kabul edilir.

Aktarım öncesinde önizleme ekranı gösterilir; geçerli ve hatalı satırlar ayrı ayrı listelenir, hatalı satırlar aktarılmaz. Aynı ID'ye sahip mevcut bir kayıt bulunduğunda atlama veya güncelleme seçeneği sunulur.

### Eksik sütunlar mevcut veriyi silmez

Dosyada bulunmayan bir sütun, "güncelle" modunda kayıttaki değeri **korur** — silmez. Bu, `Departman`, `Açıklama`, `Aktiflik` ve `İmzalı Evrak` alanlarının hepsi için geçerlidir ve önizlemede *"değişmez"* olarak gösterilir.

| Dosyadaki durum | Yeni kayıtta | Mevcut kaydı güncellerken |
|---|---|---|
| Sütun hiç yok | Varsayılan (Aktif / evrak Yok, departman boş) | Eldeki değer **korunur** |
| Sütun var, hücre boş | Boş | Boşaltılır (bilinçli temizleme) |
| Sütun var, değer dolu | Değer yazılır | Değer yazılır |

Yani bir alanı gerçekten temizlemek istiyorsanız sütunu dosyaya ekleyip hücreyi boş bırakın.

### T.C. Kimlik No ve tarih

- Doğrulamadan geçmeyen numaralar içe aktarımda **kabul edilir** (eski kayıtlar taşınabilsin diye), önizlemede sarı uyarı alır ve arşiv listesinde ⚠ ile işaretlenir. Elle kayıt açarken ise geçersiz numara kabul edilmez.
- `TC 11 hane değil` durumundaki satırlar aktarılmaz.
- `Kayıt Tarihi` geçerli bir tarih değilse yok sayılır ve o anki zaman kullanılır.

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
  arsiv.db          SQLite veritabanı (kayıtlar, kullanıcılar, oturumlar, fotoğraf üstverisi)
  arsiv.db-wal      Henüz ana dosyaya işlenmemiş son yazmalar
  arsiv.db-shm      WAL paylaşımlı bellek dosyası
  uploads/          Yüklenen fotoğraf dosyaları, kişi ID'sine göre klasörlenmiş
```

`data` klasörü sürüm kontrolüne dahil edilmez.

### Yedek alma

```bash
npm run yedekle
```

Yedek `yedekler/2026-08-21_1608/` gibi tarih damgalı bir klasöre yazılır; içinde veritabanının tek parça kopyası, fotoğraflar ve bir `GERI-YUKLEME.txt` bulunur. Hedef klasörü değiştirmek için:

```bash
node scripts/yedekle.js D:\Yedek
node scripts/yedekle.js --sadece-veritabani
```

> **Neden ayrı bir betik var?**
> Veritabanı WAL kipinde çalışır: son yazılan kayıtlar bir süre `arsiv.db` yerine `arsiv.db-wal` dosyasında bekler. Sunucu çalışırken `data` klasörünü elle kopyalarsanız, kopyalama sırasında yazılan bir kaydın yarısını almanız (bozuk yedek) mümkündür. `npm run yedekle` SQLite'ın `VACUUM INTO` komutuyla tutarlı bir anlık görüntü alır ve **sunucu açıkken de güvenlidir**.

Elle kopyalamak isterseniz **önce sunucuyu durdurun** ve `data` klasörünün tamamını (`-wal` ve `-shm` dosyaları dahil) kopyalayın.

### Geri yükleme

1. Sunucuyu durdurun
2. `data` klasörünün içindekileri bir kenara alın
3. Yedekteki `arsiv.db` dosyasını ve `uploads` klasörünü `data` içine kopyalayın
4. Sunucuyu başlatın

### Düzenli yedek

Linux'ta günlük yedek için bir cron kaydı:

```cron
0 2 * * * cd /opt/au-vpn && /usr/bin/node scripts/yedekle.js /var/yedek/au-vpn
```

Windows'ta Görev Zamanlayıcı ile aynı komut çalıştırılabilir.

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
    css/style.css       Görsel tasarım, açık/koyu tema ve mobil uyarlamalar
    js/
      theme.js          Tema yönetimi (açık / koyu / sistem)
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
    yedekle.js          Tutarlı yedek alır (sunucu açıkken de güvenli)
    verileri-sifirla.js Arşivi başlangıç durumuna döndüren bakım betiği

  data/                 Veritabanı ve yüklenen dosyalar (sürüm kontrolü dışında)
  yedekler/             npm run yedekle çıktısı (sürüm kontrolü dışında)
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
- Oturum kimlikleri HttpOnly çerezlerde taşınır; oturum kayıtları veritabanında tutulur, böylece sunucu yeniden başlatıldığında kullanıcılar düşmez
- Süresi dolmuş oturumlar saatte bir otomatik temizlenir
- `SECURE_COOKIE=1` verildiğinde oturum çerezi yalnızca HTTPS üzerinden gönderilir
- Yetki denetimleri sunucu tarafında zorunlu kılınır; arayüzdeki gizlemeler yalnızca kullanım kolaylığı içindir
- TC Kimlik No doğrulaması sunucuda da uygulanır; API'ye doğrudan gönderilen geçersiz numara da reddedilir
- TC Kimlik No arayüzde KVKK'ya uygun biçimde maskeli gösterilir
- Yüklenen dosyalar oturum denetimi olmadan sunulmaz
- Dosya adları sunucu tarafında yeniden üretilir, dizin geçişi girişimleri engellenir
- Betik çalıştırabilen görsel biçimleri (SVG) kabul edilmez
- `X-Content-Type-Options`, `X-Frame-Options` ve `Referrer-Policy` başlıkları tüm yanıtlarda gönderilir

**Yerelleştirme**

Arama ve sıralama işlemlerinde Türkçe alfabe kuralları uygulanır. SQLite'ın ASCII tabanlı karşılaştırma işlevleri yerine, noktalı ve noktasız `i` ayrımını doğru ele alan yerelleştirilmiş karşılaştırma kullanılır.

**Veri bütünlüğü**

- **Fotoğraf klasörü adlandırması.** Kişi ID'si dosya sistemi için sadeleştirilirken değiştiyse (`Şube-1`, `2026/001` gibi) klasör adının sonuna ID'nin kısa özeti eklenir. Aksi hâlde `Şube-1` ile `Çube-1` aynı klasöre düşer ve birini silmek diğerinin fotoğraflarını da silerdi. Sadeleştirmeye ihtiyaç duymayan ID'ler (`2026-001`, `4654`) eski klasör adını korur. Sunucu açılışta eski adlandırmadaki klasörleri otomatik taşır; bir klasörü birden fazla kayıt paylaşıyorsa dosyalara dokunmaz ve uyarı yazar.
- **Eksik sütunlar veri silmez.** İçe aktarmanın "güncelle" modunda, dosyada bulunmayan bir sütun (`Departman`, `Açıklama`, `Aktiflik`, `İmzalı Evrak`) kayıttaki mevcut değeri **korur**. Önizlemede bu alanlar "değişmez" olarak gösterilir. Alanı bilinçli olarak temizlemek için sütunu ekleyip boş bırakmak gerekir.
- **Kayıt tarihi doğrulanır.** İçe aktarılan `Kayıt Tarihi` geçerli bir tarih değilse yok sayılır ve o anki zaman kullanılır; aksi hâlde kayıt tarih filtrelerinde görünmez hâle gelirdi.
- **Aynı TC uyarısı.** Aynı T.C. Kimlik No birden fazla kayıtta kullanılabilir (kişinin bilinçli olarak iki kaydı olabilir), ancak kişi eklerken bu durum sarı bir uyarıyla bildirilir.
- **Fotoğraf silme.** Bir kayıt silindiğinde veritabanı satırları `ON DELETE CASCADE` ile, dosyalar ise ilgili klasörün silinmesiyle temizlenir.

---

## Bakım Betikleri

| Komut | İşlev | Sunucu açıkken |
|---|---|---|
| `npm run yedekle` | Tutarlı yedek alır (veritabanı + fotoğraflar) | ✅ güvenli |
| `npm run sifirla` | Arşivi fabrika ayarlarına döndürür | ❌ önce durdurun |

**Yedek alma**

```bash
npm run yedekle                          # yedekler/2026-08-21_1608/
node scripts/yedekle.js D:\Yedek         # başka bir hedefe
node scripts/yedekle.js --sadece-veritabani
```

Ayrıntı için [Veri Saklama ve Yedekleme](#veri-saklama-ve-yedekleme) bölümüne bakın.

**Arşivi sıfırlama**

Tüm kayıtları, fotoğrafları, açık oturumları ve yönetici dışındaki kullanıcıları siler; yönetici parolasını varsayılana döndürür. **Sunucu kapalıyken** çalıştırılmalıdır.

```bash
npm run sifirla
```

Onay istemeden çalıştırmak için `node scripts/verileri-sifirla.js --evet` kullanılabilir.

---

## Lisans

Bu proje eğitim amacıyla geliştirilmiştir.
