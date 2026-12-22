# Hifz revision

A web app for revising the surahs you have memorised, ayah by ayah. Choose any surah and ayahs, take the day's suggestions, or press Just recite and it finds your place. It plays Mishary Alafasy or Maher Al-Muaiqly as one continuous recitation, and listens to yours to mark missed or changed words. It does not judge tajweed or vowel marks.

Progress is saved on the device only. Use Back up and Restore to move it.

## Credits

- Quran text: Tanzil Project, Uthmani (Hafs), CC BY 3.0, unchanged. See `tanzil-notice.txt` and https://tanzil.net
- Recitations: Mishary Rashid Alafasy and Maher Al-Muaiqly, streamed from https://everyayah.com, with the Maqra mirror on Hugging Face as a backup. No recordings are stored here.
- Recitation listener: Tilawi FastConformer (CC BY 4.0), fine-tuned from NVIDIA's `stt_ar_fastconformer_hybrid_large_pcd_v1.0` (CC BY 4.0), with `@tilawi/quran-asr` (MIT). It runs on the device with ONNX Runtime Web (MIT).
- Page numbers: `quran-meta` (MIT)
- Fonts: Amiri Quran and Readex Pro, SIL Open Font License 1.1
