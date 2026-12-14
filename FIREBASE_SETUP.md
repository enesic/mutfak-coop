# Mutfak Co-op — 5 Adımda Ücretsiz Firebase Co-op Kurulumu

Mutfak Co-op, herhangi bir yapılandırma olmadan aynı tarayıcıda **iki sekme** üzerinden yerel Co-op testi yapabilir. İki farklı cihazdan (ör. iki telefon veya PC + telefon) internet üzerinden oynamak için ücretsiz **Firebase Spark** planıyla 5 dakikada kurulum yapabilirsiniz:

## 1. Firebase Projesi Oluşturun
1. [Firebase Console](https://console.firebase.google.com/) adresine girin ve **Add project** (Proje ekle) butonuna tıklayın.
2. Projeye bir ad verin (ör. `mutfak-coop`), Google Analytics'i kapatıp projeyi oluşturun (tamamen ücretsiz **Spark** planı yeterlidir).

## 2. Realtime Database Açın ve Kuralları Yükleyin
1. Sol menüden **Build → Realtime Database** bölümüne girin ve **Create Database** butonuna basın.
2. Size en yakın bölgeyi seçin (ör. `europe-west1`) ve **Start in locked mode** ile oluşturun.
3. Üstteki **Rules** (Kurallar) sekmesine geçip proje kökündeki `database.rules.json` içeriğini yapıştırın ve **Publish** deyin.
   > Bu kurallar yalnızca `rooms/XXXX` (4 haneli oda kodları) altına erişime izin verir ve oda listelemeyi engeller.

## 3. Web Uygulaması Ekleyin
1. Sol üstteki dişli simgesinden **Project settings** sayfasını açın.
2. **Your apps** bölümünde `</>` (Web) simgesine tıklayın, uygulama adı girip **Register app** deyin.
3. Ekranda gösterilen `firebaseConfig` bilgilerini not alın (`apiKey`, `authDomain`, `databaseURL`, `projectId`, `appId`).

## 4. `.env.local` Dosyasını Hazırlayın
1. Proje kökündeki `.env.example` dosyasını `.env.local` adıyla kopyalayın.
2. Aldığınız değerleri karşılık gelen satırlara yazın:
   ```env
   VITE_FIREBASE_API_KEY=...
   VITE_FIREBASE_AUTH_DOMAIN=...
   VITE_FIREBASE_DATABASE_URL=https://PROJE-ADINIZ-default-rtdb.europe-west1.firebasedatabase.app
   VITE_FIREBASE_PROJECT_ID=...
   VITE_FIREBASE_APP_ID=...
   ```

## 5. Çalıştırın ve İki Cihazdan Oynayın
1. Geliştirme sunucusunu başlatın:
   ```bash
   npm run dev
   ```
2. Oyunda **2 Kişilik Co-op** menüsünü açtığınızda üst rozette **Çevrimiçi · Firebase** yazısını göreceksiniz.
3. Birinci cihazda **4 Haneli Oda Aç** diyerek kodu alın; ikinci cihazda aynı 4 haneli kodu girip **Katıl** diyerek birlikte vardiyaya başlayın!
