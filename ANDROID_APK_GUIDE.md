# Mutfak Co-op — Android APK Oluşturma Rehberi

Proje Capacitor (`@capacitor/android`, `screen-orientation`, `status-bar`, `haptics`) ile tam entegre edilmiş, **`sensorLandscape`** yatay ekran kilidi, **Immersive Tam Ekran**, **ekran açık tutma (`FLAG_KEEP_SCREEN_ON`)** ve **donanım hızlandırmalı WebGL** ayarlarıyla hazırdır.

## 1. İki Telefonla İnternetten Oynamak İçin (Önerilen)
APK almadan önce `FIREBASE_SETUP.md` dosyasındaki 5 adımı uygulayıp proje köküne `.env` dosyanızı koyun. Ardından web paketini Android projesine senkronize edin:

```powershell
cd C:\Users\icene\Documents\mutfak-coop
npm run cap:sync
```

## 2. Android Studio ile Tek Tıkla APK Alma (En Kolay Yol)
1. **Android Studio** kurulu değilse indirin (içinde JDK ve Android SDK hazır gelir).
2. Aşağıdaki komutla `android/` klasörünü Android Studio'da açın:
   ```powershell
   npm run android:open
   ```
3. Gradle senkronizasyonu bitince üst menüden:
   - **Build → Build Bundle(s) / APK(s) → Build APK(s)** seçin.
4. Üretilen APK yolu:
   ```text
   C:\Users\icene\Documents\mutfak-coop\android\app\build\outputs\apk\debug\app-debug.apk
   ```
5. Bu `app-debug.apk` dosyasını iki Android telefona atıp kurun!

## 3. Komut Satırından (Gradle) APK Alma
Sisteminizde **JDK 21** (veya Android Studio JBR) ve `ANDROID_HOME` ayarlıysa doğrudan PowerShell'den APK üretebilirsiniz:

```powershell
cd C:\Users\icene\Documents\mutfak-coop
npm run cap:sync
cd android
.\gradlew.bat assembleDebug
```

## 4. Gerçek Telefonda Doğrulama Kontrol Listesi
- [ ] Uygulama otomatik **yatay (landscape)** açılıyor ve dikeye dönmüyor.
- [ ] Üst/alt sistem çubukları gizli (**tam ekran**) ve çentik alanları temiz.
- [ ] Sol başparmak (sanal joystick) ve sağ başparmak (aksiyon butonu) **aynı anda** sorunsuz çalışıyor.
- [ ] Malzeme alma, doğrama, servis ve yanma uyarılarında hafif **haptik titreşim** hissediliyor.
- [ ] İki telefonda **2 Kişilik Co-op → 4 haneli oda kodu** ile bağlanıp 60 FPS akıcı oynanabiliyor.
