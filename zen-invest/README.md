# Financial Zen — Portfolio Intelligence

Kurumsal düzeyde portföy takip ve analiz platformu.

## Özellikler
- Gerçek zamanlı kripto fiyatları (CoinGecko)
- Hisse senedi fiyatları (Finnhub API)
- USD/TRY kur dönüşümü (BIST varlıkları için)
- AI destekli portföy yorumları
- Benchmark karşılaştırma (S&P 500)
- Temettü takibi
- JSON export/backup
- localStorage persistence

## Kurulum

```bash
npm install
npm run dev
```

## Deploy (Vercel)

1. Bu klasörü GitHub'a yükle
2. vercel.com → "Import Project" → repo'yu seç
3. Deploy!

## API Anahtarları

- **Finnhub** (hisse fiyatları): https://finnhub.io — ücretsiz
- **CoinGecko** (kripto): API anahtarı gerekmez
- **ExchangeRate** (USD/TRY): API anahtarı gerekmez
