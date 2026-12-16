/* Sea Yachts closing desk. Private: every read and write is limited to Garry's
   own sign-in by the database rules in db/closings.sql. Never store bank account
   or wire numbers here. */
(function () {
  var sb = window.supabase.createClient("https://zpokavgizlkwukmonihj.supabase.co", "sb_publishable_MLFS-SAOVwE5asfMxpBL1Q_Ub7g5ly7");
  var STAGES = [["new", "New"], ["agreement", "Agreement out"], ["deposit", "Deposit in trust"], ["survey", "Due diligence"], ["title", "Title and payoff"], ["ready", "Ready to close"], ["closed", "Closed"], ["cancelled", "Cancelled"]];
  var CHECKS = [
    ["length", "Boat is over 32 feet"], ["ids", "Photo ID seen for buyer and seller, names match the title"], ["owners", "Every owner named on the title is listed and signing"],
    ["agreement", "Escrow and closing agreement signed by both"], ["psa", "Purchase agreement signed by both"],
    ["wirecall", "Wire instructions confirmed by phone with the sender"], ["deposit", "Deposit in the trust account within 3 working days of receipt"],
    ["title", "Title and lien search ordered from a documentation specialist (fee approved), or waived in writing"], ["liens", "Search results sent to both, or both waived it in writing"], ["hin", "HIN on the hull matches the title"],
    ["payoff", "Written payoff letter from the lender (if there's a loan)"], ["brief", "Due diligence brief gone over with both sides and signed"], ["survey", "Survey and sea trial done"], ["engine", "Engines checked and oil samples back, or the buyer skipped it"], ["insure", "Buyer has insurance and any loan lined up"], ["findings", "Survey findings gone over with both sides"], ["accept", "Buyer's written acceptance of the boat"],
    ["tax", "Sales tax collected, or exemption or waiver signed"], ["removal", "If a nonresident is taking the boat out of Florida tax free: state affidavit signed, original mailed to the Department of Revenue within 30 days"], ["docs", "Bill of sale and title forms signed (notarized where needed)"],
    ["funds", "All closing money cleared in trust"], ["statement", "Each side signed its closing statement, and so did you"],
    ["paid", "Payoff, seller and fees paid out; trust balance is zero"], ["filed", "Title or Coast Guard documentation filed by the specialist, copies sent to both"]];
  var TEXT = ["boat", "hin", "location", "buyer_name", "buyer_email", "buyer_phone", "buyer_address", "seller_name", "seller_email", "seller_phone", "seller_address", "lender", "customer_note", "notes"];
  var NUM = ["length_ft", "price", "deposit", "payoff", "sales_tax", "other_fees", "fee_if_fails"], DATE = ["survey_by", "accept_by", "closing_on"];
  var all = [], cur = null, money = [];
  var $ = function (id) { return document.getElementById(id); };
  var esc = function (s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); };
  var num = function (v) { return Number(String(v == null ? "" : v).replace(/[^0-9.]/g, "")) || 0; };
  var usd = function (n) { return (n < 0 ? "-$" : "$") + Math.abs(n).toLocaleString("en-US", { minimumFractionDigits: n % 1 ? 2 : 0, maximumFractionDigits: 2 }); };
  var day = function (d) { return d ? new Date(d + "T12:00:00").toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" }) : "Not set"; };
  var label = function (s) { return (STAGES.find(function (x) { return x[0] === s; }) || ["", s])[1]; };
  var cents = function (n) { return Math.round(n * 100) / 100; };

  /* Amounts kept with the checklist, so the database needs no new columns. The credit comes off what the Buyer pays
     and what the Seller gets. The holdback is Seller money that stays in trust after closing until something is finished. */
  var EXTRA = [["survey_fee", "You at the survey or haul-out ($)", "500 for a Florida survey, or your quote"], ["credit", "Survey allowance or credit to buyer ($)", ""], ["holdback", "Held back from seller in trust ($)", "Until repairs or title are done"]];
  var CO = [["co_buyer", "Second buyer, if any"], ["co_seller", "Second owner on the title, if any"]];
  /* 1.5% of the price, $300 minimum, $3,000 maximum. Same as seayachts.net/closing.
     Attending the survey, only when they ask for it, is separate: $500 in Florida, a quoted price elsewhere.
     It's paid before the survey, so it's never added to the closing figures. Kept with the checklist. */
  function surveyFee(c) { return num(c.checklist && c.checklist.survey_fee); }
  function fee(price) { return price ? cents(Math.min(3000, Math.max(300, price * 0.015))) : 0; }
  function figures(c) {
    var t = surveyFee(c), f = fee(num(c.price)), b = c.fee_payer === "buyer" ? f : c.fee_payer === "seller" ? 0 : cents(f / 2), s = cents(f - b);
    var x = c.checklist || {}, credit = num(x.credit), hold = num(x.holdback);
    var buyerTotal = cents(num(c.price) - credit + num(c.sales_tax) + num(c.other_fees) + b);
    return { fee: f, survey: t, credit: credit, hold: hold, buyerFee: b, sellerFee: s, buyerTotal: buyerTotal, buyerOwes: cents(buyerTotal - num(c.deposit)), sellerNet: cents(num(c.price) - credit - num(c.payoff) - hold - s) };
  }
  function held() { return cents(money.reduce(function (t, m) { return m.voided_at ? t : t + (m.direction === "in" ? 1 : -1) * Number(m.amount); }, 0)); }

  function view(v) { ["signin", "list", "file"].forEach(function (x) { $(x).classList.toggle("hidden", x !== v); }); window.scrollTo(0, 0); }

  async function load() {
    var r = await sb.from("closings").select("*").order("created_at", { ascending: false }).limit(500);
    view("list");
    if (r.error) {
      $("rows").innerHTML = '<div class="setup"><h3>One setup step left</h3><p>The closing tables aren’t in the database yet, or this sign-in can’t see them. Run <b>db/closings.sql</b> in the Supabase SQL Editor once, then reload this page.</p><p class="hint">' + esc(r.error.message) + '</p></div>';
      $("new").disabled = true; return false;
    }
    all = r.data; rows(); return true;
  }
  function rows() {
    var f = $("filter").value, l = all.filter(function (c) { return f === "all" || (f === "open" ? c.stage !== "closed" && c.stage !== "cancelled" : c.stage === f); });
    $("rows").innerHTML = l.length ? l.map(function (c) {
      return '<article class="card"><div class="card-head" data-open="' + c.id + '" tabindex="0" role="button"><div><h3>' + esc(c.boat) + '</h3><div class="meta">' + esc(c.ref) + " · " + usd(num(c.price)) + " · " + esc(c.buyer_name || "Buyer not added") + " from " + esc(c.seller_name || "seller not added") + (c.closing_on ? " · closes " + day(c.closing_on) : "") + '</div></div><div><span class="pill">' + label(c.stage) + "</span></div></div></article>";
    }).join("") : '<div class="empty">No closings here yet.</div>';
  }

  function field(k, l, span, type, ph) {
    var v = cur[k]; if (NUM.indexOf(k) >= 0 && !Number(v)) v = "";
    return '<div class="' + (span || "") + '"><label for="c-' + k + '">' + l + '</label>' + (type === "area" ? '<textarea id="c-' + k + '" style="min-height:84px" placeholder="' + (ph || "") + '">' + esc(v) + "</textarea>" : '<input id="c-' + k + '" type="' + (type || "text") + '"' + (NUM.indexOf(k) >= 0 ? ' inputmode="decimal"' : "") + ' value="' + esc(v) + '" placeholder="' + (ph || "") + '">') + "</div>";
  }
  function select(k, l, opts) { return '<div><label for="c-' + k + '">' + l + '</label><select id="c-' + k + '">' + opts.map(function (o) { return '<option value="' + o[0] + '"' + (cur[k] === o[0] ? " selected" : "") + ">" + o[1] + "</option>"; }).join("") + "</select></div>"; }

  function render() {
    var saved = !!cur.id;
    $("file").innerHTML =
      '<div class="bar"><div><button class="btn small light" data-a="list">Back to all closings</button><h2 style="margin-top:14px">' + esc(cur.boat || "New closing") + '</h2><div class="muted">' + (saved ? esc(cur.ref) : "Not saved yet") + '</div></div></div>' +
      '<form class="block" id="form" novalidate><h3>The deal</h3><div class="grid">' +
      field("boat", "Boat (year, builder, model)", "span2") + field("length_ft", "Length (ft)") + select("stage", "Stage", STAGES) +
      field("hin", "HIN or official number", "span2") + field("location", "Where is the boat?", "span2") +
      "<h4>Buyer</h4>" + field("buyer_name", "Full name") + '<div><label for="c-co_buyer">' + CO[0][1] + '</label><input id="c-co_buyer" value="' + esc((cur.checklist && cur.checklist.co_buyer) || "") + '"></div>' + field("buyer_email", "Email", "", "email") + field("buyer_phone", "Phone", "", "tel") + field("buyer_address", "Address") +
      "<h4>Seller</h4>" + field("seller_name", "Full name") + '<div><label for="c-co_seller">' + CO[1][1] + '</label><input id="c-co_seller" value="' + esc((cur.checklist && cur.checklist.co_seller) || "") + '"></div>' + field("seller_email", "Email", "", "email") + field("seller_phone", "Phone", "", "tel") + field("seller_address", "Address") +
      "<h4>Money</h4>" + field("price", "Agreed price ($)") + field("deposit", "Deposit ($)") + field("payoff", "Loan payoff ($)") + field("lender", "Lender") +
      field("sales_tax", "Sales tax collected ($)") + field("other_fees", "Title and other buyer costs ($)") + select("fee_payer", "Who pays the closing fee?", [["split", "Split evenly"], ["buyer", "Buyer"], ["seller", "Seller"]]) + field("fee_if_fails", "Fee if the sale falls through ($)") +
      EXTRA.map(function (x) { return '<div><label for="c-' + x[0] + '">' + x[1] + '</label><input id="c-' + x[0] + '" inputmode="decimal" placeholder="' + x[2] + '" value="' + (num(cur.checklist && cur.checklist[x[0]]) || "") + '"></div>'; }).join("") +
      "<h4>Dates</h4>" + field("survey_by", "Survey done by", "", "date") + field("accept_by", "Buyer accepts or rejects by", "", "date") + field("closing_on", "Closing date", "", "date") +
      "<h4>Notes</h4>" + field("customer_note", "Message on the buyer and seller’s status page", "span2", "area", "e.g. Survey is booked for Tuesday.") + field("notes", "Private notes (only you see these)", "span2", "area", "Never put bank or wire numbers here.") +
      '</div><div class="sum" id="sum"></div><div class="actions" style="margin-top:20px"><button class="btn" type="submit">Save</button><span class="msg" id="msg" role="status"></span></div></form>' +
      (saved ? '<div class="block"><h3>Checklist</h3><div class="checks">' + CHECKS.map(function (k) { return '<label class="check"><input type="checkbox" data-check="' + k[0] + '"' + (cur.checklist && cur.checklist[k[0]] ? " checked" : "") + "><span>" + k[1] + "</span></label>"; }).join("") + "</div></div>" +
        '<div class="block"><h3>Trust money log</h3><p class="hint" style="margin:0 0 12px">A record of what moved for this deal. It doesn’t move money, and it doesn’t replace your bank records or monthly trust reconciliation. Entries can’t be changed. If one is wrong, void it and add it again.</p><div id="money"></div></div>' +
        '<div class="block"><h3>Papers</h3><p class="hint" style="margin:0 0 14px">These fill in from the deal above, so save it first. Each paper opens in its own window, with boxes to type in anything else. It saves as you go. Never type bank numbers, except on the wire instructions, which keep them on this computer only. Then print it or save it as a PDF. Have your attorney approve all of these before you use them the first time.</p><h4 style="margin:16px 0 8px">Sign</h4><div class="actions"><button class="btn light" data-doc="purchase">Purchase agreement</button><button class="btn light" data-doc="exclude">What\u2019s not included</button><button class="btn light" data-doc="agreement">Escrow and closing agreement</button></div><h4 style="margin:16px 0 8px">Deposit</h4><div class="actions"><button class="btn light" data-doc="wire">Wire instructions</button><button class="btn light" data-doc="receipt">Deposit receipt</button></div><h4 style="margin:16px 0 8px">Due diligence</h4><div class="actions"><button class="btn light" data-doc="brief">Due diligence brief</button><button class="btn light" data-doc="accept">Acceptance</button><button class="btn light" data-doc="change">Change of terms</button><button class="btn light" data-doc="reject">Rejection notice</button><button class="btn light" data-doc="extend">Date extension</button></div><h4 style="margin:16px 0 8px">Close</h4><div class="actions"><button class="btn light" data-doc="payoff">Loan payoff authorization</button><button class="btn light" data-doc="buyerst">Buyer closing statement</button><button class="btn light" data-doc="sellerst">Seller closing statement</button><button class="btn light" data-doc="bill">Bill of sale</button><button class="btn light" data-doc="delivery">Delivery receipt</button></div><h4 style="margin:16px 0 8px">Nonresident taking the boat out of Florida</h4><p class="hint" style="margin:0 0 10px">The state’s own affidavit for skipping Florida sales tax, updated July 2024. The sale has to go through a registered dealer or broker, so check with the Department of Revenue that a closing counts before you use it. Mail them the signed original, with the bill of sale and closing statement, within 30 days.</p><div class="actions"><a class="btn light" href="https://floridarevenue.com/taxes/tips/Documents/TIP_24A01-10.pdf" target="_blank" rel="noopener">Open the state affidavit</a></div></div>' +
        '<div class="block"><h3>Buyer and seller status page</h3><p class="hint" style="margin:0 0 14px">Shows the stage, dates and your message. No names, prices or amounts. Send it only to the two of them.</p><div class="actions"><button class="btn light" data-a="copy">Copy the link</button><a class="btn light" href="' + esc(statusUrl()) + '" target="_blank" rel="noopener">See what they see</a><span class="msg ok" id="copied" role="status"></span></div></div>' : '<p class="muted">Save to open the checklist, money log, papers and status page.</p>');
    sum(); if (saved) drawMoney(); view("file");
  }
  function statusUrl() { return location.origin + "/closing-status?c=" + (cur.token || ""); }
  function read() {
    var o = {};
    TEXT.forEach(function (k) { o[k] = $("c-" + k).value.trim() || null; });
    NUM.forEach(function (k) { var n = num($("c-" + k).value); o[k] = k === "length_ft" ? (n || null) : n; });
    DATE.forEach(function (k) { o[k] = $("c-" + k).value || null; });
    o.stage = $("c-stage").value; o.fee_payer = $("c-fee_payer").value;
    o.checklist = Object.assign({}, cur.checklist); EXTRA.forEach(function (x) { var n = num($("c-" + x[0]).value); if (n) o.checklist[x[0]] = n; else delete o.checklist[x[0]]; });
    CO.forEach(function (x) { var t = $("c-" + x[0]).value.trim(); if (t) o.checklist[x[0]] = t; else delete o.checklist[x[0]]; });
    return o;
  }
  function sum() {
    var f = figures(read()), cell = function (l, v, w) { return '<div class="' + (w ? "warn" : "") + '"><b>' + v + "</b><span>" + l + "</span></div>"; };
    $("sum").innerHTML = cell("Your closing fee", usd(f.fee)) + (f.survey ? cell("Survey or haul-out, paid before you go", usd(f.survey)) : "") + cell("Buyer still owes at closing", usd(f.buyerOwes), f.buyerOwes < 0) + cell("Seller receives", usd(f.sellerNet), f.sellerNet < 0) + (cur.id ? cell("In trust now", usd(held()), held() < 0) : "");
  }
  function drawMoney() {
    $("money").innerHTML = (money.length ? '<table class="money"><thead><tr><th>Date</th><th>What</th><th class="hide-sm">Who</th><th class="num">In</th><th class="num">Out</th><th></th></tr></thead><tbody>' + money.map(function (m) {
      return '<tr class="' + (m.voided_at ? "void" : "") + '"><td>' + esc(m.on_date) + "</td><td>" + esc(m.what) + '</td><td class="hide-sm">' + esc(m.party) + '</td><td class="num">' + (m.direction === "in" ? usd(Number(m.amount)) : "") + '</td><td class="num">' + (m.direction === "out" ? usd(Number(m.amount)) : "") + "</td><td>" + (m.voided_at ? "Void: " + esc(m.void_reason) : '<button class="btn small light" data-void="' + m.id + '">Void</button>') + "</td></tr>";
    }).join("") + "</tbody></table>" : '<div class="empty">Nothing logged yet.</div>') +
      '<form class="grid" id="mform" style="margin-top:8px"><div><label for="m-dir">In or out</label><select id="m-dir"><option value="in">Into trust</option><option value="out">Out of trust</option></select></div><div><label for="m-amt">Amount ($)</label><input id="m-amt" inputmode="decimal" required></div><div><label for="m-date">Date</label><input id="m-date" type="date" required></div><div><label for="m-party">From or to</label><input id="m-party" placeholder="Buyer, seller, lender" required></div><div class="span2"><label for="m-what">What for</label><input id="m-what" placeholder="Deposit, loan payoff, closing fee" required></div><div class="span2 actions" style="align-self:end;margin-top:0"><button class="btn" type="submit">Add entry</button><span class="msg" id="m-msg" role="status"></span></div></form>';
    var d = new Date(); $("m-date").value = d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
  }

  async function open(id) {
    var c = all.find(function (x) { return x.id === id; }); if (!c) return;
    var r = await sb.from("closing_money").select("*").eq("closing_id", id).order("on_date").order("created_at");
    if (r.error) return alert("Could not load the money log. Try again.");
    cur = c; money = r.data; render();
  }
  async function save() {
    var o = read(), msg = $("msg"); msg.className = "msg";
    if (!o.boat) { msg.textContent = "Add the boat first."; return; }
    if (o.length_ft && o.length_ft <= 32 && !confirm("This boat is " + o.length_ft + " ft. You only close boats over 32 feet. Save anyway?")) return;
    if (o.stage === "closed" && cur.id && held() !== 0 && !confirm("The log still shows " + usd(held()) + " in trust. Mark this closed anyway?")) return;
    msg.textContent = "Saving..."; o.updated_at = new Date().toISOString();
    var r = cur.id ? await sb.from("closings").update(o).eq("id", cur.id).select().single() : await sb.from("closings").insert(o).select().single();
    if (r.error) { msg.textContent = "Could not save: " + r.error.message; return; }
    var was = cur.id; cur = r.data; all = was ? all.map(function (x) { return x.id === cur.id ? cur : x; }) : [cur].concat(all);
    if (!was) { money = []; history.replaceState(null, "", "/closing-desk"); }
    render(); $("msg").className = "msg ok"; $("msg").textContent = "Saved.";
  }

  /* ---------- Printable papers ---------- */
  var line = '<span class="ln"></span>';
  var SIGNERS = {};   /* "A and B" as printed, to each person who signs */
  function sign(names) { names = names.reduce(function (a, n) { return a.concat((SIGNERS[n[1]] || [n[1]]).map(function (x) { return [n[0], x]; })); }, []); return '<div class="sg">' + names.map(function (n) { return "<div>" + line + "<small>" + esc(n[0]) + (n[1] ? ": " + esc(n[1]) : "") + "</small>" + line + "<small>Date</small></div>"; }).join("") + "</div>"; }
  function tbl(r) { return "<table>" + r.map(function (x) { return "<tr" + (x[2] ? ' class="t"' : "") + "><td>" + esc(x[0]) + '</td><td class="n">' + (x[1] && x[1].h ? x[1].h : esc(x[1])) + "</td></tr>"; }).join("") + "</table>"; }
  /* Blanks. B, X and T are boxes to fill in on the paper itself: a line, a tick box, a block of text.
     What's typed is kept with the closing under its key, so the same answer shows on every paper that uses it. */
  var BL = "____________________", V = {};
  function H(h) { return { h: h }; }
  function B(k, w) { return '<input class="b" data-k="' + k + '" data-w="' + (w || 22) + '" aria-label="Fill in" value="' + esc(V[k] || "") + '">'; }
  function X(k, label) { return '<label class="x"><input type="checkbox" data-k="' + k + '"' + (V[k] ? " checked" : "") + "> " + label + "</label> "; }
  function T(k, n) { return '<textarea data-k="' + k + '" rows="' + (n || 4) + '" aria-label="Fill in">' + esc(V[k] || "") + "</textarea>"; }
  function day2(d) { return d ? day(d) : BL; }
  function party(n, a) { return "<b>" + esc(n || BL) + "</b>, of " + esc(a || BL); }
  function terms(a) { return "<ol>" + a.map(function (x) { return "<li><b>" + x[0] + "</b> " + x[1] + "</li>"; }).join("") + "</ol>"; }
  function about(c) { return "<p>This is part of the purchase agreement dated " + B("agreement_date", 18) + " between " + esc(c.seller_name || BL) + " (the “Seller”) and " + esc(c.buyer_name || BL) + " (the “Buyer”) for the <b>" + esc(c.boat) + "</b>" + (c.hin ? " (" + esc(c.hin) + ")" : "") + ".</p>"; }
  /* The trust account details for the wire sheet. They stay in this browser: never in this file, which anyone can read, and never in the database. */
  var WK = "sy-wire-details";
  function wireGet() { try { return JSON.parse(localStorage.getItem(WK)) || {}; } catch (e) { return {}; } }
  function wirePut(k, v) { try { var w = wireGet(); if (v) w[k] = v; else delete w[k]; localStorage.setItem(WK, JSON.stringify(w)); return true; } catch (e) { return false; } }
  function L(k, w) { return '<input class="b" data-l="' + k + '" data-w="' + w + '" autocomplete="off" aria-label="Fill in" value="' + esc(wireGet()[k] || "") + '">'; }
  function boatTbl(c, who) { return tbl(who.concat([["Boat", c.boat], ["Boat’s name", H(B("boat_name"))], ["HIN or official number", c.hin || BL], ["State title and registration numbers", H(B("title_no"))], ["Engines", H(B("engines", 34))], ["Engine serial numbers", H(B("engine_serials", 34))], ["Tender, trailer or other units", H(B("units", 34))], ["Closing date", day2(c.closing_on)]])); }
  var DOCS = {
    purchase: function (c) {
      if (!num(c.price)) { alert("Add the agreed price first."); return null; }
      return ["Vessel Purchase Agreement", "<p>" + party(c.seller_name, c.seller_address) + " (the “Seller”) agrees to sell, and " + party(c.buyer_name, c.buyer_address) + " (the “Buyer”) agrees to buy, the boat below on these terms. Agreement date: " + B("agreement_date", 18) + "</p>" +
        tbl([["Boat", c.boat], ["Boat’s name", H(B("boat_name"))], ["Length", num(c.length_ft) ? num(c.length_ft) + " ft" : BL], ["HIN or official number", c.hin || BL], ["State title and registration numbers", H(B("title_no"))], ["Engines", H(B("engines", 34))], ["Tender, trailer or other units", H(B("units", 34))], ["Purchase price", usd(num(c.price))], ["Deposit", usd(num(c.deposit))], ["Balance due at closing", usd(cents(num(c.price) - num(c.deposit)))], ["Both sides sign by", H(B("sign_by"))], ["Survey and sea trial completed by", day2(c.survey_by)], ["Buyer accepts, renegotiates or rejects by", day2(c.accept_by)], ["Closing on or before", day2(c.closing_on)], ["Where the boat is delivered", c.location || BL]]) +
        "<h2>Additional terms</h2>" + T("additional_terms") +
        terms([
          ["Getting started.", "If both sides haven’t signed by the date above, this agreement has no effect. It becomes binding once both have signed and the deposit has cleared."],
          ["What’s included.", "The sale includes the engines, equipment, electronics and accessories aboard when the Buyer signs, except items on a written list of what’s not included. The Seller gives the Buyer that list within two days after both sign. If the Buyer doesn’t accept the list, the Buyer may end this agreement in writing within two business days of getting it, and the deposit is returned."],
          ["The deposit.", "Within three business days after both sides sign, the Buyer will send the deposit to the escrow trust account of Sea Yachts LLC, a licensed Florida yacht brokerage. Sea Yachts holds it under the separate Escrow and Closing Agreement, and it is applied to the purchase price at closing."],
          ["Survey and sea trial.", "The Buyer may have the boat surveyed and sea-trialed. The Buyer chooses and pays the surveyor, the yard and the haul-out. The sea trial is at the Seller’s risk and expense. The purchase depends on the Buyer being satisfied with the results, in the Buyer’s own judgment. It also depends on these conditions, if checked: " + X("if_finance", "Financing") + X("if_insure", "Insurance") + X("if_other", "Other:") + B("if_other_text", 26)],
          ["Accept, renegotiate or reject.", "By the date above, the Buyer will tell the Seller in writing that the Buyer (a) accepts the boat, (b) proposes a change in price, repairs or terms, or (c) rejects the boat. A change counts only when both sides sign it. If the Buyer rejects the boat, or does not accept it in writing by that date, this agreement ends and the deposit is returned to the Buyer, unless both sides sign an extension."],
          ["Condition of the boat.", "Except for the Seller’s promises in this agreement, the boat is sold as is, where is, with all faults. The Buyer relies on the Buyer’s own inspection, judgment and advisers, and not on ads or descriptions."],
          ["The Seller’s promises about title.", "The Seller promises that, at closing, the Seller owns the boat or has legal authority to sell it, and will deliver it free of all loans, mortgages, liens, claims, taxes and duties owed, including maritime liens for wages, repairs, dockage, fuel or supplies. Any loan listed in writing will be paid from the sale money at closing. The Seller will defend the title. These promises continue after closing."],
          ["No other sale.", "While this agreement is in effect, the Seller will not sell the boat, or agree to sell it, to anyone else. After the Buyer accepts the boat, the Seller will not use it except to get it ready for closing."],
          ["Companies and trusts.", "A buyer or seller that is a company or trust will show, before closing, that it is in good standing and that the person signing has authority."],
          ["Closing.", "At closing, the Seller delivers the signed title or Coast Guard transfer documents, a signed bill of sale, any lien releases, the keys, and the boat with everything included. The Buyer delivers the balance in cleared funds, by bank wire. Payment, papers and possession change hands together."],
          ["Loss, damage and storms.", "The Seller carries the risk of loss or damage until closing and delivery. If damage, a storm or another event outside a side’s control causes a delay, the dates move by the time needed to deliver the boat in the same condition. If that takes more than 30 days, or the repairs would cost more than 5% of the purchase price, either side may end this agreement and the deposit is returned to the Buyer."],
          ["Taxes and costs.", "The Buyer pays sales or use tax, and title and registration costs. The Seller pays any loans and liens, and costs from before closing. Property tax is not divided unless the additional terms say so."],
          ["If the Buyer defaults.", "If the Buyer has accepted the boat, the Seller is ready to close and the Buyer does not close, the Seller may keep the deposit as agreed damages. Both sides agree that it is a fair estimate of the loss and not a penalty, and it is the Seller’s only remedy for that default."],
          ["If the Seller defaults.", "If the Buyer is ready to close and the Seller does not close, the Buyer may have the deposit back in full or ask a court to order the sale."],
          ["Sea Yachts’ role.", "Sea Yachts LLC holds the money and handles the closing for both sides. In this sale it is not either side’s broker or agent, and it earns no commission. It is not a surveyor, insurer, lender, title company or attorney, and does not guarantee the boat, its title or either side’s performance. If the two sides disagree about the deposit, it keeps holding it until both sign written instructions or a court decides. Each side may have an attorney review this agreement before signing."],
          ["Disputes and law.", "The two sides will first try to settle any dispute directly, then by mediation, before going to court. Florida law governs this agreement, along with any federal maritime law that applies."],
          ["Everything in writing.", "Deadlines matter in this agreement. It is the whole agreement between the Buyer and the Seller, and it also binds their heirs and successors. Any change, extension or waiver must be in writing and signed by both. Neither side may assign it without the other’s written consent. It may be signed electronically and in separate copies, and notices may be sent by email. If one part can’t be enforced, the rest still applies."]
        ]) + sign([["Buyer", c.buyer_name], ["Seller", c.seller_name]])];
    },
    exclude: function (c) {
      return ["What’s Not Included", about(c) + "<p>These items are aboard or have been shown with the boat, but the Seller is keeping them. Everything else aboard stays with the boat.</p>" + T("excluded_items", 8) + "<p>If nothing is listed, nothing is excluded.</p>" + sign([["Seller", c.seller_name], ["Accepted by Buyer", c.buyer_name]])];
    },
    brief: function (c) {
      var li = function (a) { return "<ul>" + a.map(function (x) { return "<li><b>" + x[0] + "</b> " + x[1] + "</li>"; }).join("") + "</ul>"; };
      return ["Due Diligence Brief", "<p>For the purchase of the <b>" + esc(c.boat) + "</b>" + (c.hin ? " (" + esc(c.hin) + ")" : "") + ". This explains the step between signing and deciding. The purchase agreement controls if anything here reads differently.</p>" +
        tbl([["Survey and sea trial done by", day2(c.survey_by)], ["Buyer decides in writing by", day2(c.accept_by), 1], ["Closing on or before", day2(c.closing_on)]]) +
        "<h2>What the Buyer does</h2>" + li([
          ["Hire a surveyor.", "Choose your own, and ask about their accreditation and experience with this type of boat. The survey is for you, and you pay for it. Haul the boat so the bottom, running gear and through-hulls get checked."],
          ["Check the engines.", "A hull surveyor usually doesn’t go inside the engines. Have an engine mechanic inspect them, the generator and the drives, and take oil samples."],
          ["Run a sea trial.", "Take the boat to full power, watch the gauges, and try the steering, electronics, pumps, air conditioning and everything else aboard."],
          ["Get a title and lien search.", "Match the hull number to the title. Find out who owns the boat and whether any loan or lien is recorded. A documentation specialist can do this for a separate fee."],
          ["Call your insurer and lender now.", "Ask what they need. Many want a recent survey, and may ask for repairs before they say yes."],
          ["Check what stays with the boat.", "Read the list of what’s not included and tell us quickly if you don’t agree with it."]]) +
        "<h2>What the Seller does</h2>" + li([
          ["Have the boat ready.", "Clean, fueled and running, with batteries charged and every locker, bilge and engine space open to inspect."],
          ["Have the papers ready.", "Title or Coast Guard documentation, registration, service records, and the lender’s name and contact if there’s a loan."],
          ["Run the sea trial.", "The Seller or the Seller’s captain runs the boat, with the Seller’s insurance still in force."],
          ["Tell what you know.", "Share known problems up front. They come out in the survey, and surprises are what end deals."]]) +
        "<h2>What Sea Yachts does</h2><p>Keeps the dates, goes over the survey findings with both of you, and prepares the paper for whatever the Buyer decides. If you can’t be at the survey, Sea Yachts can attend for $500 in Florida, or for a quoted price elsewhere. Its practical opinion is not a survey or a guarantee.</p>" +
        "<h2>How it ends</h2>" + li([["Accept.", "The Buyer signs a vessel acceptance. After that, the deposit is at risk if the Buyer doesn’t close."], ["Renegotiate.", "You both sign a change of terms for a new price, a credit or repairs."], ["Reject.", "The Buyer signs a rejection notice, and the deposit goes back as the purchase agreement says."], ["Do nothing.", "If the Buyer hasn’t accepted in writing by the date, the deal ends and the deposit goes back. If you need more time, both of you sign a date extension before that date."]]) +
        "<p><b>By signing, you confirm that you got this brief and had the chance to ask questions.</b></p>" + sign([["Buyer", c.buyer_name], ["Seller", c.seller_name]])];
    },
    accept: function (c) {
      return ["Vessel Acceptance", about(c) + "<p>The Buyer has finished inspecting the boat and accepts it in its present condition. The Buyer’s conditions in the purchase agreement are satisfied or waived, except:</p><p>" + X("accept_none", "No exceptions") + X("accept_open", "Still open, listed here:") + "</p>" + T("accept_list", 3) +
        "<h2>Additional terms</h2>" + T("accept_terms", 3) + "<p>The Buyer has inspected the boat and had the chance to survey and sea-trial it, or chose not to. Any surveyor worked for the Buyer, even if someone else suggested the name. The Buyer is relying on that inspection, and not on ads, descriptions or promises that aren’t in the purchase agreement.</p><p>The Buyer will pay the balance and close on or before " + day2(c.closing_on) + ". From now on, the deposit of " + usd(num(c.deposit)) + " is not refundable, unless the Seller defaults, the Seller can’t deliver clear title, the boat is lost or damaged as described in the purchase agreement, or an item listed above as still open is not resolved. If the Buyer doesn’t close when the purchase agreement requires it, the Buyer directs Sea Yachts LLC to pay the deposit to the Seller as that agreement says.</p>" + sign([["Buyer", c.buyer_name], ["Received by Seller", c.seller_name]])];
    },
    change: function (c) {
      return ["Change of Terms", about(c) + "<h2>Why the terms are changing</h2>" + T("change_why", 3) + "<h2>New terms</h2>" +
        tbl([["Purchase price", H(usd(num(c.price)) + " changes to " + B("new_price", 14))], ["Credit to the Buyer at closing", H(B("credit", 14))], ["Buyer accepts or rejects by", H(day2(c.accept_by) + " changes to " + B("new_accept_by", 18))], ["Closing date", H(day2(c.closing_on) + " changes to " + B("new_closing", 18))]]) +
        "<h2>Repairs to finish before closing</h2>" + T("repairs", 5) + "<p>Paid by: " + X("rep_seller", "Seller") + X("rep_buyer", "Buyer") + X("rep_split", "Split:") + B("rep_split_text", 16) + " Not to exceed " + B("rep_max", 12) + "</p><p>The Buyer may check the repairs before closing. If they aren’t done, the two sides may sign a price change or an extension, or the Buyer may reject the boat and get the deposit back.</p><p>Any line left blank stays as it was. Everything else in the purchase agreement stays the same, and the deposit carries over. These changes count once both sides have signed.</p>" + sign([["Buyer", c.buyer_name], ["Seller", c.seller_name]])];
    },
    reject: function (c) {
      return ["Vessel Rejection Notice", about(c) + "<p>The Buyer rejects the boat and ends the purchase agreement, because:</p>" + [["rj_survey", "The survey found problems the Buyer won’t accept"], ["rj_trial", "The sea trial was not satisfactory"], ["rj_title", "Clear title could not be delivered"], ["rj_finance", "Financing was not approved"], ["rj_insure", "Insurance could not be obtained"], ["rj_other", "Other, explained below"]].map(function (x) { return "<div>" + X(x[0], x[1]) + "</div>"; }).join("") + T("rj_notes", 3) +
        "<p>The date to accept or reject the boat is " + day2(c.accept_by) + ". Date of this notice: " + B("rj_date", 18) + "</p><p>The Buyer asks Sea Yachts LLC to return the deposit of " + usd(num(c.deposit)) + ". By signing below, the Seller agrees to the return, and neither side owes the other anything more under the purchase agreement.</p>" + sign([["Buyer", c.buyer_name], ["Seller", c.seller_name]])];
    },
    extend: function (c) {
      return ["Date Extension", about(c) + "<p>Both sides agree to move the dates filled in below. Any line left blank stays as it was.</p>" + tbl([["Survey and sea trial", H(day2(c.survey_by) + " moves to " + B("ext_survey", 18))], ["Accept, renegotiate or reject", H(day2(c.accept_by) + " moves to " + B("ext_accept", 18))], ["Closing", H(day2(c.closing_on) + " moves to " + B("ext_closing", 18))]]) +
        "<h2>Reason</h2>" + T("ext_why", 3) + "<p>Everything else in the purchase agreement stays the same. Both sides should sign before the old date passes.</p>" + sign([["Buyer", c.buyer_name], ["Seller", c.seller_name]])];
    },
    bill: function (c) {
      if (!num(c.price)) { alert("Add the agreed price first."); return null; }
      return ["Vessel Bill of Sale", "<p>For " + usd(num(c.price)) + ", received in full, " + party(c.seller_name, c.seller_address) + " (the “Seller”) sells and transfers to " + party(c.buyer_name, c.buyer_address) + " (the “Buyer”) all ownership of this boat:</p>" +
        tbl([["Boat", c.boat], ["Boat’s name", H(B("boat_name"))], ["Length", num(c.length_ft) ? num(c.length_ft) + " ft" : BL], ["HIN", c.hin || BL], ["Coast Guard official number", H(B("official_no"))], ["State title and registration numbers", H(B("title_no"))], ["Engines", H(B("engines", 34))], ["Engine serial numbers", H(B("engine_serials", 34))], ["Type of propulsion", H(B("propulsion"))], ["State where the boat is mainly used", H(B("use_state"))]]) +
        "<h2>Tender, trailer or other units in this sale</h2>" + tbl([1, 2].reduce(function (t, n) { return t.concat([["Unit " + n + ": year, make, model and type", H(B("unit" + n, 34))], ["Unit " + n + ": hull number or VIN", H(B("unit" + n + "_id", 24))], ["Unit " + n + ": share of the price", H(B("unit" + n + "_value", 14))]]); }, [])) + "<p>The Seller owns the boat and any units listed, sells them free of all loans, liens and claims, and will defend that ownership against anyone who claims otherwise. In every other way, they are sold as is, where is, with no warranty of condition or fitness for a purpose.</p>" + sign([["Seller", c.seller_name], ["Buyer", c.buyer_name]]) +
        '<div class="nt"><b>Notary, if your state or lender requires one</b><p>State of ' + BL + " County of " + BL + "</p><p>Acknowledged before me by ☐ physical presence or ☐ online notarization on " + BL + " by " + esc(c.seller_name || "the Seller") + ", who is personally known to me or produced " + BL + " as identification.</p><p>Notary public: " + BL + " Commission expires: " + BL + "</p></div>"];
    },
    payoff: function (c) {
      return ["Loan Payoff Authorization", "<p>" + esc(c.seller_name || "The Seller") + " (the “Seller”) is selling the <b>" + esc(c.boat) + "</b>" + (c.hin ? " (" + esc(c.hin) + ")" : "") + " and authorizes the lender below to share the payoff amount and loan details with Sea Yachts LLC, the closing agent, and to accept the payoff from it.</p>" +
        tbl([["Lender", c.lender || BL], ["Loan number, last four digits only", H(B("loan_last4", 8))], ["Estimated payoff", num(c.payoff) ? usd(num(c.payoff)) : BL], ["Closing date", day2(c.closing_on)]]) +
        "<p>Please send Sea Yachts a written payoff letter that is good through the closing date, with the daily interest and how to pay. Once the loan is paid, please release the lien and send the lien release and title to Sea Yachts. The Seller directs Sea Yachts to pay this loan from the sale money at closing.</p>" + sign([["Seller and borrower", c.seller_name]])];
    },
    delivery: function (c) {
      return ["Delivery Receipt", about(c) + "<p>The Seller delivered the boat and the items checked below, and the Buyer took possession.</p>" + tbl([["Date and time", H(B("dl_when", 26))], ["Place", c.location || BL], ["Engine hours", H(B("dl_hours"))]]) + [["dl_keys", "Keys, fobs and codes"], ["dl_docs", "Title or registration, manuals and service records"], ["dl_gear", "Electronics, safety gear and other equipment included in the sale"], ["dl_units", "Tender or trailer"], ["dl_other", "Other, listed below"]].map(function (x) { return "<div>" + X(x[0], x[1]) + "</div>"; }).join("") + T("dl_notes", 3) + "<p>From this moment, the risk of loss and responsibility for the boat, including insurance, belong to the Buyer.</p>" + sign([["Seller", c.seller_name], ["Buyer", c.buyer_name]])];
    },
    agreement: function (c, f) {
      var who = { buyer: "the Buyer", seller: "the Seller", split: "the Buyer and the Seller, half each" }[c.fee_payer];
      return ["Escrow and Closing Agreement", tbl([["Boat", c.boat], ["HIN or official number", c.hin || "____________________"], ["Buyer", c.buyer_name || ""], ["Seller", c.seller_name || ""], ["Purchase price", usd(num(c.price))], ["Deposit", usd(num(c.deposit))], ["Survey completed by", day(c.survey_by)], ["Buyer accepts or rejects by", day(c.accept_by)], ["Closing date", day(c.closing_on)]]) +
        "<ol>" + [
          ["What Sea Yachts does.", "The Buyer and the Seller have agreed on this sale between themselves. They appoint Sea Yachts LLC (“Sea Yachts”), a licensed Florida yacht brokerage, License EBK 7110, to hold the sale money in escrow and to handle the closing under this agreement and their purchase agreement."],
          ["Sea Yachts is neutral.", "Sea Yachts acts for the closing and not for either side. It does not negotiate price or terms for either side, and does not give legal or tax advice. If asked, it will go over the survey findings and give both sides its practical opinion of the boat, at no extra charge. If asked, it will attend the survey for a flat $500 in Florida, or for a price agreed in writing first anywhere else. That payment is due before the survey and covers its time, so once it has attended, the payment is not refunded, even if the sale does not close. If it does not attend, the payment is returned. If asked, its licensed captain will handle the haul-out for a price agreed in writing first. That opinion is not a survey, an inspection or a guarantee, and each side decides for itself. Each side may use its own attorney, broker or surveyor."],
          ["Holding the money.", "Sea Yachts will place the deposit and any other sale money it receives in its escrow trust account within three working days of receipt, and will not mix it with its own money."],
          ["Releasing the money.", "Sea Yachts releases the money only (a) at closing, as shown on the closing statements, with the Buyer and the Seller each signing their own; (b) to the Buyer, if the Buyer rejects the boat in writing by the date above or the purchase agreement otherwise requires the deposit to be returned; (c) on written instructions signed by both; or (d) as a court orders."],
          ["If there is a disagreement.", "If the Buyer and the Seller disagree about the money, Sea Yachts will keep it in trust until both sign written instructions or a court decides. Sea Yachts may deposit the money with a court and ask it to decide."],
          ["The fee.", "The closing fee is " + usd(f.fee) + " (1.5% of the purchase price, $300 minimum, $3,000 maximum)" + ", paid by " + who + " at closing. " + (num(c.fee_if_fails) ? "If the sale does not close, the fee is " + usd(num(c.fee_if_fails)) + "." : "If the sale does not close, no closing fee is due.") + (f.survey ? " The parties have asked Sea Yachts to attend the survey, handle the haul-out, or both, for " + usd(f.survey) + ", which is separate from the closing fee." : "")],
          ["Not included.", "The fee does not cover the survey, haul-out, sales tax, state or Coast Guard fees, or a documentation agent. Any of these paid through Sea Yachts will be listed on the closing statement at cost."],
          ["The paperwork.", "Sea Yachts will prepare the purchase agreement, the bill of sale, the loan payoff paperwork and the other documents needed to close. If the parties hire a documentation specialist, the specialist will prepare the bill of sale and any Coast Guard documentation, for a separate fee that both sides approve first."],
          ["Title and loans.", "Sea Yachts does not search title. The parties may hire a documentation specialist to search the boat\u2019s ownership and recorded liens, and Sea Yachts will not release the money until both have the results or have waived the search in writing. If money is owed on the boat, the lender is paid from the sale money at closing. Sea Yachts does not guarantee title or the condition or value of the boat."],
          ["Wire safety.", "Before sending money, the sender will call Sea Yachts at the number published on seayachts.net to confirm the instructions. Sea Yachts does not change wire instructions by email."],
          ["Governing law.", "Florida law governs this agreement. It may be signed in separate copies, and changes must be in writing and signed by the Buyer, the Seller and Sea Yachts."]
        ].map(function (x) { return "<li><b>" + x[0] + "</b> " + x[1] + "</li>"; }).join("") + "</ol>" + sign([["Buyer", c.buyer_name], ["Seller", c.seller_name], ["Sea Yachts LLC", "Garry Chupurdy Jr., Broker"]])];
    },
    receipt: function (c) {
      var dep = money.filter(function (m) { return m.direction === "in" && !m.voided_at; });
      if (!dep.length) { alert("Log the deposit in the money log first."); return null; }
      return ["Deposit Receipt", "<p>Sea Yachts LLC received the money below for the purchase of the <b>" + esc(c.boat) + "</b>" + (c.hin ? " (" + esc(c.hin) + ")" : "") + " by " + esc(c.buyer_name || "the Buyer") + " from " + esc(c.seller_name || "the Seller") + ". It is held in the Sea Yachts escrow trust account under the parties’ Escrow and Closing Agreement.</p>" +
        tbl(dep.map(function (m) { return [day(m.on_date) + ", " + m.what + ", from " + m.party, usd(Number(m.amount))]; }).concat([["Total received", usd(cents(dep.reduce(function (t, m) { return t + Number(m.amount); }, 0))), 1]])) + sign([["Sea Yachts LLC", "Garry Chupurdy Jr., Broker"]])];
    },
    buyerst: function (c, f) {
      if (!num(c.price)) { alert("Add the agreed price first."); return null; }
      return ["Buyer Closing Statement", boatTbl(c, [["Buyer", c.buyer_name || BL], ["Address", c.buyer_address || BL], ["Seller", c.seller_name || BL]]) + "<h2>The money</h2>" +
        tbl([["Purchase price", usd(num(c.price))]].concat(f.credit ? [["Less survey allowance or credit", "-" + usd(f.credit)]] : [], [["Sales tax collected", usd(num(c.sales_tax))], ["Title, registration, documentation and other costs", usd(num(c.other_fees))], ["Closing fee, Buyer’s share", usd(f.buyerFee)], ["Total", usd(f.buyerTotal), 1], ["Less deposit held in trust", "-" + usd(num(c.deposit))], ["Balance due from the Buyer", usd(f.buyerOwes), 1], ["Of that, coming from the Buyer’s lender", H(B("finance_amt", 14))]])) +
        "<h2>Notes</h2>" + T("buyerst_notes", 3) + "<p>The Buyer approves this statement and directs Sea Yachts LLC to pay out the Buyer’s money it holds as shown, once the closing is complete.</p>" + sign([["Buyer", c.buyer_name], ["Sea Yachts LLC", "Garry Chupurdy Jr., Broker"]])];
    },
    sellerst: function (c, f) {
      if (!num(c.price)) { alert("Add the agreed price first."); return null; }
      return ["Seller Closing Statement", boatTbl(c, [["Seller", c.seller_name || BL], ["Address", c.seller_address || BL], ["Buyer", c.buyer_name || BL]]) +
        (num(c.payoff) ? "<h2>Loan payoff</h2>" + tbl([["Lender", c.lender || BL], ["Payoff", usd(num(c.payoff))], ["Good through", H(B("payoff_until", 18))], ["Interest per day", H(B("payoff_perdiem", 12))]]) : "") + "<h2>The money</h2>" +
        tbl([["Purchase price", usd(num(c.price))]].concat(f.credit ? [["Less survey allowance or credit to the Buyer", "-" + usd(f.credit)]] : [], num(c.payoff) ? [["Less loan payoff" + (c.lender ? " to " + c.lender : ""), "-" + usd(num(c.payoff))]] : [], [["Less closing fee, Seller’s share", "-" + usd(f.sellerFee)]], f.hold ? [["Less amount held back in trust", "-" + usd(f.hold)]] : [], [["Due to the Seller at closing", usd(f.sellerNet), 1]])) +
        (f.hold ? "<h2>When the amount held back is released</h2>" + T("holdback_terms", 3) : "") + "<h2>Notes</h2>" + T("sellerst_notes", 3) + "<p>The Seller approves this statement and directs Sea Yachts LLC to pay out the sale money as shown.</p>" + sign([["Seller", c.seller_name], ["Sea Yachts LLC", "Garry Chupurdy Jr., Broker"]])];
    },
    wire: function (c) {
      return ["Wire Instructions", '<div class="nt"><b>Call before you send anything.</b><p>Call Sea Yachts at ' + esc((window.SY_PHONE || {}).nice || "the number on seayachts.net") + " and confirm these details by voice before you send a wire. Look the number up yourself at seayachts.net. We never change wire instructions by email or text. If you get a message with different details, don’t send money. Call us.</p></div>" +
        tbl([["Account name", H(L("name", 30))], ["Account number", H(L("account", 22))], ["Routing number for wires", H(L("routing", 14))], ["SWIFT code, for wires from outside the U.S.", H(L("swift", 14))], ["Bank", H(L("bank", 30))], ["Bank address", H(L("address", 38))], ["Bank contact and phone", H(L("contact", 30))]]) +
        "<h2>Put this on the wire</h2>" + tbl([["File", cur.ref], ["Boat", c.boat], ["HIN or official number", c.hin || BL], ["From", H(B("wire_from", 30))], ["Amount", H(B("wire_amount", 16))]]) + "<p>Wires only, please. Tell us when it’s sent, and we’ll confirm when it arrives.</p>"];
    }
  };
  /* Keep what was typed on a paper. Reads the file fresh first, so a tick or note saved meanwhile isn't lost. */
  function keeper(id) {
    var q = Promise.resolve();
    return function (k, v) {
      var go = q.then(async function () {
        var g = await sb.from("closings").select("checklist").eq("id", id).single(); if (g.error) throw g.error;
        var next = Object.assign({}, g.data.checklist), p = Object.assign({}, next.papers); if (v) p[k] = v; else delete p[k]; next.papers = p;
        var r = await sb.from("closings").update({ checklist: next }).eq("id", id); if (r.error) throw r.error;
        if (cur && cur.id === id) cur.checklist = next;
      });
      q = go.catch(function () {}); return go;
    };
  }
  /* Runs inside the paper's window. */
  function fill(win, save) {
    var D = win.document, note = D.getElementById("note"), busy = 0, bad = {};
    function fit(e) { if (e.className === "b") e.style.width = Math.max(Number(e.dataset.w), e.value.length + 2) + "ch"; else if (e.tagName === "TEXTAREA") { e.style.height = "auto"; e.style.height = Math.max(e.rows * 24, e.scrollHeight + 2) + "px"; } }
    function say() { note.textContent = busy ? "Saving..." : Object.keys(bad).length ? "Not saved. Check your connection, then change that box again." : "Saved."; }
    D.querySelectorAll("[data-l]").forEach(function (e) {
      fit(e); e.addEventListener("input", function () { fit(e); });
      e.addEventListener("change", function () { note.textContent = wirePut(e.dataset.l, e.value.trim()) ? "Saved on this computer only." : "This browser won’t save it. Type it in each time."; });
    });
    D.querySelectorAll("[data-k]").forEach(function (e) {
      fit(e); e.addEventListener("input", function () { fit(e); });
      e.addEventListener("change", function () {
        var k = e.dataset.k, v = e.type === "checkbox" ? e.checked : e.value.trim(); busy++; say();
        D.querySelectorAll('[data-k="' + k + '"]').forEach(function (o) { if (o !== e) { if (o.type === "checkbox") o.checked = e.checked; else { o.value = e.value; fit(o); } } });
        save(k, v).then(function () { delete bad[k]; }, function () { bad[k] = 1; }).then(function () { busy--; say(); });
      });
    });
  }
  function print(kind) {
    V = (cur.checklist && cur.checklist.papers) || {};
    var c = Object.assign({}, cur), k = cur.checklist || {}; SIGNERS = {};
    [["buyer_name", "co_buyer"], ["seller_name", "co_seller"]].forEach(function (x) { if (c[x[0]] && k[x[1]]) { var both = c[x[0]] + " and " + k[x[1]]; SIGNERS[both] = [c[x[0]], k[x[1]]]; c[x[0]] = both; } });
    var d = DOCS[kind](c, figures(c)); if (!d) return;
    var w = window.open("", "_blank"); if (!w) return alert("Your browser blocked the new window. Allow pop-ups for this site.");
    w.document.write('<!doctype html><html lang="en"><head><meta charset="utf-8"><title>' + esc(d[0] + " " + cur.ref) + '</title><style>body{font:11.5pt/1.5 Georgia,serif;color:#111;max-width:720px;margin:30px auto;padding:0 20px}h1{font-size:20pt;font-weight:400;margin:0 0 4px}h2{font-size:13pt;margin:22px 0 6px}.top{border-bottom:1px solid #111;padding-bottom:12px;margin-bottom:18px;font-size:10pt}table{width:100%;border-collapse:collapse;margin:10px 0 16px}td{padding:6px 0;border-bottom:1px solid #ccc;vertical-align:top}.n{text-align:right}.t td{font-weight:700;border-bottom:1px solid #111}ol,ul{padding-left:22px}li{margin-bottom:9px}.sg{display:grid;grid-template-columns:1fr 1fr;gap:26px 34px;margin-top:30px}.sg div{break-inside:avoid}.ln{display:block;border-bottom:1px solid #111;height:34px}small{font-size:9.5pt}.nt{border:1px solid #111;padding:10px 14px;margin-top:26px;break-inside:avoid;font-size:10.5pt}button{font:500 12pt sans-serif;padding:9px 18px;margin:0 14px 22px 0}#note{font:11pt sans-serif;color:#444}input.b,textarea{font:inherit;color:inherit;border:0;border-bottom:1px solid #111;border-radius:0;background:#EAF3F7;padding:1px 4px;max-width:100%;box-sizing:border-box}textarea{display:block;width:100%;border:1px solid #999;padding:8px 10px;margin:0 0 14px;resize:vertical;line-height:24px}input:focus,textarea:focus{outline:2px solid #8A4B2A}.n input.b{text-align:right}.x{margin-right:14px;white-space:nowrap}.x input{width:15px;height:15px;vertical-align:-2px;margin:0 3px 0 0}@media print{button,#note{display:none}input.b,textarea{background:none;outline:none!important;resize:none}body{margin:0}@page{margin:18mm}}</style></head><body><button onclick="print()">Print or save as PDF</button><span id="note" role="status">' + (kind === "wire" ? "Type your bank details once. They’re saved on this computer only, never on the website." : d[1].indexOf("data-k=") > 0 ? "Type in the blue boxes. It saves as you go." : "") + '</span><div class="top"><h1>' + esc(d[0]) + "</h1>Sea Yachts LLC, licensed and bonded Florida yacht brokerage, License EBK 7110. File " + esc(cur.ref) + "</div>" + d[1] + "</body></html>");
    w.document.close(); fill(w, keeper(cur.id));
  }

  /* ---------- Clicks ---------- */
  $("filter").addEventListener("change", rows);
  $("new").addEventListener("click", function () { cur = { stage: "new", fee_payer: "split" }; money = []; render(); });
  $("back").addEventListener("click", function () { if (!$("signin").classList.contains("hidden")) return; load(); });
  $("rows").addEventListener("click", function (e) { var r = e.target.closest("[data-open]"); if (r) open(r.dataset.open); });
  $("rows").addEventListener("keydown", function (e) { var r = e.target.closest("[data-open]"); if (r && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); open(r.dataset.open); } });
  $("file").addEventListener("input", function (e) { if (e.target.closest("#form")) sum(); });
  $("file").addEventListener("change", async function (e) {
    var k = e.target.dataset && e.target.dataset.check; if (!k) return;
    var next = Object.assign({}, cur.checklist); if (e.target.checked) next[k] = new Date().toISOString(); else delete next[k];
    var r = await sb.from("closings").update({ checklist: next }).eq("id", cur.id);
    if (r.error) { e.target.checked = !e.target.checked; return alert("Could not save that tick. Try again."); }
    cur.checklist = next; sum();
  });
  $("file").addEventListener("click", async function (e) {
    var b = e.target.closest("button"); if (!b) return;
    if (b.dataset.a === "list") return load();
    if (b.dataset.doc) return print(b.dataset.doc);
    if (b.dataset.a === "copy") { try { await navigator.clipboard.writeText(statusUrl()); $("copied").textContent = "Copied."; } catch (x) { window.prompt("Copy this link:", statusUrl()); } return; }
    if (b.dataset.void) {
      var why = window.prompt("Why is this entry wrong?"); if (!why || !why.trim()) return;
      var r = await sb.from("closing_money").update({ voided_at: new Date().toISOString(), void_reason: why.trim() }).eq("id", b.dataset.void);
      if (r.error) return alert("Could not void it. Try again.");
      money.forEach(function (m) { if (m.id === b.dataset.void) { m.voided_at = "x"; m.void_reason = why.trim(); } }); drawMoney(); sum();
    }
  });
  $("file").addEventListener("submit", async function (e) {
    e.preventDefault();
    if (e.target.id === "form") return save();
    var o = { closing_id: cur.id, direction: $("m-dir").value, amount: num($("m-amt").value), on_date: $("m-date").value, party: $("m-party").value.trim(), what: $("m-what").value.trim() };
    if (!o.amount || !o.on_date || !o.party || !o.what) { $("m-msg").textContent = "Fill in every box."; return; }
    if (o.direction === "out" && o.amount > held()) { $("m-msg").textContent = "Only " + usd(held()) + " is in trust for this deal."; return; }
    var r = await sb.from("closing_money").insert(o).select().single();
    if (r.error) { $("m-msg").textContent = "Could not save: " + r.error.message; return; }
    money.push(r.data); drawMoney(); sum();
  });

  (async function () {
    var s = await sb.auth.getSession();
    if (!s.data || !s.data.session) return view("signin");
    if (!(await load())) return;
    var q = new URLSearchParams(location.search).get("inquiry"); if (!q) return;
    var r = await sb.from("inquiries").select("*").eq("id", q).single(); if (r.error) return;
    var i = r.data, m = i.message || "", side = /CLOSING REQUEST\. Seller/.test(m) ? "seller" : "buyer", p = m.match(/Agreed price: ([^.\n]*)/);
    cur = { stage: "new", fee_payer: "split", boat: i.your_yacht, location: i.yacht_location, price: num(p && p[1]), notes: m };
    cur[side + "_name"] = i.name; cur[side + "_email"] = i.email; cur[side + "_phone"] = i.phone; money = []; render();
  })();
})();
