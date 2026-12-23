# টেস্ট চালানো
```
npm install --no-save jsdom     # শুধু jsdom-ভিত্তিক টেস্টের জন্য
for t in units ledger erpbatch pm entrybar entrybar-tiles tiles flow invops reports reports-ui migrate boot-smoke; do node tests/$t.test.js | tail -1; done
```
আসল অ্যাপের কোড মক Firestore/jsdom-এ চালানো হয়; আসল Firebase বা ব্রাউজার নয়। boot-smoke টেস্টে মূল ৩.১৮ ফোল্ডার `../orig` থাকলে অপরিবর্তিত ফাইলের বাইট-তুলনাও হয়।
