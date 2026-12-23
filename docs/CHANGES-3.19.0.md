# Business ERP 3.19.x — পরিবর্তনের তালিকা

## 3.19.1 (সংশোধনী)
- বুট-স্ক্রিনে "🔄 সংযোগ হচ্ছে..." লিখে নীরবে আটকে থাকা বন্ধ: config.js/Firebase SDK লোড না হলে কারণসহ বার্তা; ১৫ সেকেন্ডের বেশি আটকে থাকলে "ধাপ + সংগৃহীত ত্রুটি + আবার চেষ্টা/ক্যাশ পরিষ্কার" নির্ণয়-বক্স; enablePersistence ঝুলে গেলে ৭ সেকেন্ড পর ক্যাশ ছাড়াই এগোনো (js/boot.js, index.html)
- পুরনো Firestore Rules ধরা: চালুর পর ৩.১৯-এর নতুন ৬টি কালেকশনে অনুমতি না থাকলে লাল ব্যানার; সেভ ব্যর্থ হলে "Rules পুরনো (permission-denied)" বার্তা (js/boot.js, js/core-data.js)
- firestore.rules.txt-এ RULES_VERSION মার্কার ও হালনাগাদ শিরোনাম
- নতুন টেস্ট: tests/boot-scenarios.test.js (আসল index.html ও সব স্ক্রিপ্টসহ ৬টি বুট-পরিস্থিতি)

---

# Business ERP 3.19.0 — পরিবর্তনের তালিকা

3.18.x → 3.19.0। বিদ্যমান অ্যাপ নতুন করে লেখা হয়নি; বিদ্যমান কোনো ফাংশন মুছে ফেলা হয়নি (৩.১৮-এর সব টপ-লেভেল ফাংশন ৩.১৯-এও আছে — স্বয়ংক্রিয়ভাবে মিলিয়ে দেখা হয়েছে)।

## নতুন ফাইল
- js/units-engine.js — কেন্দ্রীয় একক/SFT/বক্স-পিস রূপান্তর ইঞ্জিন (BigInt, ফ্লোট-ত্রুটিহীন)
- js/ledger.js — স্টক-লেজার, erpBatch (অ্যাটমিক গার্ড, idempotency, লট)
- js/product-master.js — পণ্য মাস্টারের সম্প্রসারণ
- js/tiles.js — লট, কাটিং, রেমন্যান্ট সহায়ক
- js/inventory-ops.js — ড্যামেজ ও স্টক অ্যাডজাস্টমেন্ট
- js/inv-reports.js — ইনভেন্টরি/টাইলস/ক্ষতির রিপোর্ট ট্যাব
- js/migrate-319.js — ডেটা মাইগ্রেশন (ওপেনিং/ব্যালেন্সিং লেজার এন্ট্রি)
- tests/ , docs/

## পরিবর্তিত ফাইল (ছোট, লক্ষ্যভিত্তিক পরিবর্তন)
- firestore.rules.txt
- index.html
- js/boot.js
- js/core-data.js
- js/entry-bar.js
- js/purchase-extra.js
- js/purchase.js
- js/reports.js
- js/returns.js
- js/sales.js
- js/settings.js
- js/stock.js
- sw.js
- cloud-functions/scheduled-backup.js

## অপরিবর্তিত ফাইল (৩.১৮-এর সাথে বাইট-সমান — স্বয়ংক্রিয়ভাবে যাচাই করা)
- chart.umd.js
- cloud-functions/scheduled-backup.js
- config.js
- icon-192.png
- icon-512-maskable.png
- icon-512.png
- js/barcode.js
- js/cashbook.js
- js/dashboard.js
- js/dues.js
- js/expenses.js
- js/holds.js
- js/license.js
- js/mobile.js
- js/paymeth.js
- js/print-share.js
- js/tips.js
- lib/JsBarcode.code128.min.js
- lib/html5-qrcode.min.js
- manifest.json
- mobile.css
- style.css
- theme-xp.css

অপরিবর্তিত মডিউল: লাইসেন্স (license.js), ক্যাশবুক, বাকি/দেনা-পাওনা (dues.js), খরচ (expenses.js), বারকোড (barcode.js), ড্যাশবোর্ড (dashboard.js), ইনভয়েস প্রিন্ট/শেয়ার (print-share.js), হোল্ড, পেমেন্ট-মেথড, মোবাইল, সব CSS, manifest, config.js (Firebase কনফিগ)।

## টেস্ট ফলাফল (node)
- units 44 পাস, 0 ফেল
- ledger 18 পাস, 0 ফেল
- erpbatch 16 পাস, 0 ফেল
- pm 11 পাস, 0 ফেল
- entrybar 31 পাস, 0 ফেল
- entrybar-tiles 20 পাস, 0 ফেল
- tiles 29 পাস, 0 ফেল
- flow 24 পাস, 0 ফেল
- invops 22 পাস, 0 ফেল
- reports 28 পাস, 0 ফেল
- reports-ui 13 পাস, 0 ফেল
- migrate 11 পাস, 0 ফেল
- boot-smoke 10 পাস, 0 ফেল

মোট 277টি পাস, 0টি ফেল।

## যা আসল Firebase/ব্রাউজারে চালিয়ে দেখা হয়নি
টেস্টগুলো আসল অ্যাপের কোড মক Firestore ও jsdom-এ চালিয়ে করা। আসল Firebase (Rules, transaction, অফলাইন সিঙ্ক), আসল ব্রাউজার/মোবাইলের লেআউট, প্রিন্ট ও ব্যারকোড স্ক্যানার হাতে পরীক্ষা করতে হবে — docs/DEPLOYMENT.md-এর চেকলিস্ট দেখুন।
