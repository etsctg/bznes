# ডেটা কাঠামো — ৩.১৯ সংযোজন

বিদ্যমান কালেকশনের নাম/ফিল্ড অপরিবর্তিত; শুধু ঐচ্ছিক ফিল্ড যোগ। ফিল্ড না থাকলে আচরণ ৩.১৮-এর মতোই।

## erp_products (নতুন ঐচ্ছিক ফিল্ড)
category, subcategory, model, design, desc, status('inactive'), productType('tile'|'general'), wholesaleSell, minSell (প্রধান এককে),
conv: { v:1, type:'tile'|'general', dp, units:[{name, ratio | inv, sell?}], tile:{lengthIn, widthIn, pcsPerBox, sftPerPiece, sftPerBoxManual?, sellSft?, finish?, series?, thicknessMm?} }
- `ratio` = ১ একক = কত প্রধান একক; `inv` = ১ প্রধান একক = কত এই একক। `sell` = ওই এককের আলাদা বিক্রয়মূল্য।
- টাইলসে altUnit='বক্স', factor=পিস/বক্স রাখা হয় — পুরনো স্ক্রিন সামঞ্জস্যের জন্য।
- stock সবসময় প্রধান এককে (টাইলসে পিস)।

## erp_stock_ledger (নতুন, শুধু-যোগ)
id (= নির্ধারিত লেনদেন আইডি), type(opening|purchase|purchase_return|sale|sale_return|damage|adjustment|cutting|remnant_creation|remnant_sale|void), refId, refType, productId, lotId, batchId, shadeId, date, unit, txnQty, baseQty, stockIn, stockOut, runningBalance, balanceApprox, unitCost, totalCost, userId, createdAt, affectsStock(false হলে স্টক-নেটে ধরা হয় না), note
- দ্বিতীয়বার একই id লেখা যায় না → ডাবল-প্রয়োগ আটকায় (Rules: update নিষেধ)।

## erp_product_lots (নতুন)
id = `L:<পণ্য>:<শেড>:<ব্যাচ>`, productId, shade, batch, qty (পিস), value (মোট কস্ট; কস্ট/পিস = value/qty), receivedAt, lastDate
- পণ্যের `stock` = লটের qty-র যোগফল + "লট ছাড়া" অংশ।

## erp_remnants (নতুন)
id (`R-CUT-…`), productId, shade, batch, lotId, sft, remainingSft, costPerSft, location, size, status(available|void), cutId, saleId, date

## erp_cutting (নতুন)
id (`CUT-…`), saleId, productId, lotId, shade, batch, pieces, spp, soldSft, remnantSft, wasteSft, wasteCost, remnantId, status(active|void), date

## erp_damage, erp_stock_adjustments (নতুন, সংশোধন নতুন এন্ট্রি দিয়ে)
damage: date, type, productId, lotId, baseQty, unit, sft, costPerBase, loss, reason, person, by
adjustment: date, kind(opening|in|out|count|assign), productId, lotId, direction, baseQty, costPerBase, value, lotOnly, systemQty, countedQty, reason, by

## erp_sales.items[] (নতুন ঐচ্ছিক ফিল্ড)
lotId, shade, batch (লট-লাইনে); cut:{pieces, soldSft, remnantSft, wasteSft, spp, remnantPieceEq, location, size, remnantId}, cutId (কাটা লাইনে); remnantId (রেমন্যান্ট বিক্রয়ে)
- পুরনো ইনভয়েসে এসব নেই — আগের মতোই খোলে ও প্রিন্ট হয়।
- কাটা লাইনের qty = বিক্রিত অংশের পিস-সমতুল্য (যেমন ২ SFT = ০.৫); স্টক কমে `cut.pieces` (১ পিস) দিয়ে।

## erp_purchases.items[] — shade, batch (ঐচ্ছিক)

## স্টক হিসাব
Closing = Opening + Stock In − Stock Out (প্রধান এককে)। রেমন্যান্ট ও কাটা-বিক্রির লেজার এন্ট্রি `affectsStock:false`।
কস্টিং: সাধারণ পণ্যে বিদ্যমান ওয়েটেড-এভারেজ (WAC); টাইলসে লট-নির্দিষ্ট কস্ট (বিক্রয়ের COGS = লটের কস্ট/পিস × পরিমাণ); রেমন্যান্টের কস্ট = মূল লট-কস্ট থেকে আনুপাতিক।
