#!/usr/bin/env python3
"""
Clean forensic migration from MoneyManager (.mmbak / .sqlite) to Money Tracker v2.1 (JPY-Only).

Usage:
  python3 00_System/money-tracker/scripts/migrate_mmbak.py <path-to-.mmbak-or-.sqlite> [--out-dir 00_System/money-tracker/data]
"""

from __future__ import annotations

import argparse
import csv
import json
import sqlite3
from collections import defaultdict
from datetime import datetime, timedelta, timezone
from pathlib import Path

NOW_ISO = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%S.000Z")

ACC_MAP = {
    "Cash": "acc_cash",
    "Checking": "acc_yucho_chk",
    "Savings": "acc_yucho_sav",
    "Payment": "acc_yucho_pay",
    "Paypay Credit": "acc_paypay_cc",
    "Suica": "acc_suica",
    "Myple": "acc_myple",
    "Paypay": "acc_paypay",
    "Loan": "acc_loan",
}

LIABILITY_ACCS = {"acc_paypay_cc", "acc_loan"}

FIXED_KEYWORDS = (
    "rent", "gas", "water", "electricity", "data",
    "health insurance", "chatgpt", "gemini", "mext",
)


def make_accounts(init_bal: dict[str, int]) -> list[dict]:
    return [
        {"id": "acc_cash", "group": "cash", "name": "Cash", "initial_balance": init_bal.get("acc_cash", 0), "sort_order": 1, "archived": False, "updated_at": NOW_ISO},
        {"id": "acc_yucho_chk", "group": "bank", "name": "Yucho Checking", "initial_balance": init_bal.get("acc_yucho_chk", 0), "sort_order": 2, "archived": False, "updated_at": NOW_ISO},
        {"id": "acc_yucho_sav", "group": "bank", "name": "Yucho Savings", "initial_balance": init_bal.get("acc_yucho_sav", 0), "sort_order": 3, "archived": False, "updated_at": NOW_ISO},
        {"id": "acc_yucho_pay", "group": "bank", "name": "Yucho Payment", "initial_balance": init_bal.get("acc_yucho_pay", 0), "sort_order": 4, "archived": False, "updated_at": NOW_ISO},
        {"id": "acc_paypay_cc", "group": "card", "name": "PayPay Credit", "initial_balance": init_bal.get("acc_paypay_cc", 0), "sort_order": 5, "archived": False, "updated_at": NOW_ISO},
        {"id": "acc_suica", "group": "prepaid", "name": "Suica", "initial_balance": init_bal.get("acc_suica", 0), "sort_order": 6, "archived": False, "updated_at": NOW_ISO},
        {"id": "acc_myple", "group": "prepaid", "name": "Myple", "initial_balance": init_bal.get("acc_myple", 0), "sort_order": 7, "archived": False, "updated_at": NOW_ISO},
        {"id": "acc_paypay", "group": "prepaid", "name": "PayPay", "initial_balance": init_bal.get("acc_paypay", 0), "sort_order": 8, "archived": False, "updated_at": NOW_ISO},
        {"id": "acc_loan", "group": "loan", "name": "Loan / Receivable", "initial_balance": init_bal.get("acc_loan", 0), "sort_order": 9, "archived": False, "updated_at": NOW_ISO},
    ]


def make_categories() -> list[dict]:
    return [
        {"id": "cat_food", "type": "expense", "name": "Food", "subcategories_csv": "Groceries,Eating out,Cafe,Drinks", "color": "#FF9F43", "icon": "utensils", "sort_order": 1, "archived": False, "updated_at": NOW_ISO},
        {"id": "cat_household", "type": "expense", "name": "Household", "subcategories_csv": "Rent,Electricity,Gas,Water,Internet & Data,Supplies,Appliances", "color": "#EF5A52", "icon": "home", "sort_order": 2, "archived": False, "updated_at": NOW_ISO},
        {"id": "cat_transport", "type": "expense", "name": "Transport", "subcategories_csv": "Public Transport,Bus,Train,Taxi,Flight", "color": "#FACC15", "icon": "train", "sort_order": 3, "archived": False, "updated_at": NOW_ISO},
        {"id": "cat_education", "type": "expense", "name": "Study & AI Tools", "subcategories_csv": "AI Subs,Software,Books,Research,Tuition", "color": "#84CC16", "icon": "book", "sort_order": 4, "archived": False, "updated_at": NOW_ISO},
        {"id": "cat_personal", "type": "expense", "name": "Personal & Health", "subcategories_csv": "Health Insurance,Clinic,Pharmacy,Gym,Clothing,Haircut,Laundry", "color": "#2DD4BF", "icon": "heart", "sort_order": 5, "archived": False, "updated_at": NOW_ISO},
        {"id": "cat_hobbies", "type": "expense", "name": "Hobbies & Travel", "subcategories_csv": "Travel,Entertainment,Games", "color": "#A78BFA", "icon": "sparkles", "sort_order": 6, "archived": False, "updated_at": NOW_ISO},
        {"id": "cat_social", "type": "expense", "name": "Social & Gift", "subcategories_csv": "Gift,Meals with friends,Events", "color": "#F472B6", "icon": "gift", "sort_order": 7, "archived": False, "updated_at": NOW_ISO},
        {"id": "cat_fees", "type": "expense", "name": "Bank & Admin Fees", "subcategories_csv": "ATM Fee,Transfer Fee,Paperwork", "color": "#64748B", "icon": "receipt", "sort_order": 8, "archived": False, "updated_at": NOW_ISO},
        {"id": "cat_other_exp", "type": "expense", "name": "Other", "subcategories_csv": "Misc,Needs Review", "color": "#94A3B8", "icon": "tag", "sort_order": 9, "archived": False, "updated_at": NOW_ISO},
        {"id": "cat_salary", "type": "income", "name": "Scholarship / Salary", "subcategories_csv": "MEXT Stipend,RA,Part-time,Bonus", "color": "#2F80ED", "icon": "wallet", "sort_order": 1, "archived": False, "updated_at": NOW_ISO},
        {"id": "cat_refund", "type": "income", "name": "Refund / Cashback", "subcategories_csv": "Reimbursement,Points,Tax Refund", "color": "#10B981", "icon": "refresh", "sort_order": 2, "archived": False, "updated_at": NOW_ISO},
        {"id": "cat_other_inc", "type": "income", "name": "Other Income", "subcategories_csv": "Gift,Misc", "color": "#64748B", "icon": "plus", "sort_order": 3, "archived": False, "updated_at": NOW_ISO},
    ]


def make_budgets() -> list[dict]:
    return [
        {"id": "bgt_total", "cycle_key": "DEFAULT", "category_id": "TOTAL", "limit_amount": 94000, "updated_at": NOW_ISO, "deleted": False},
        {"id": "bgt_household", "cycle_key": "DEFAULT", "category_id": "cat_household", "limit_amount": 44500, "updated_at": NOW_ISO, "deleted": False},
        {"id": "bgt_food", "cycle_key": "DEFAULT", "category_id": "cat_food", "limit_amount": 25000, "updated_at": NOW_ISO, "deleted": False},
    ]


def make_templates() -> list[dict]:
    return [
        {"id": "tpl_uni_dorm", "title": "Uni → Dorm", "type": "expense", "amount": 310, "account_id": "acc_suica", "to_account_id": "", "category_id": "cat_transport", "subcategory": "Public Transport", "bucket": "routine", "tags": "", "note": "Uni - Dorm", "sort_order": 1, "updated_at": NOW_ISO, "deleted": False},
        {"id": "tpl_dorm_uni", "title": "Dorm → Uni", "type": "expense", "amount": 310, "account_id": "acc_suica", "to_account_id": "", "category_id": "cat_transport", "subcategory": "Public Transport", "bucket": "routine", "tags": "", "note": "Dorm - Uni", "sort_order": 2, "updated_at": NOW_ISO, "deleted": False},
        {"id": "tpl_topup_suica", "title": "Top-up Suica", "type": "transfer", "amount": 1000, "account_id": "acc_cash", "to_account_id": "acc_suica", "category_id": "", "subcategory": "", "bucket": "", "tags": "", "note": "Cash → Suica", "sort_order": 3, "updated_at": NOW_ISO, "deleted": False},
        {"id": "tpl_canteen", "title": "Canteen", "type": "expense", "amount": 480, "account_id": "acc_myple", "to_account_id": "", "category_id": "cat_food", "subcategory": "Eating out", "bucket": "routine", "tags": "", "note": "Canteen", "sort_order": 4, "updated_at": NOW_ISO, "deleted": False},
        {"id": "tpl_atm_fee", "title": "ATM Fee", "type": "expense", "amount": 220, "account_id": "acc_yucho_chk", "to_account_id": "", "category_id": "cat_fees", "subcategory": "ATM Fee", "bucket": "routine", "tags": "", "note": "ATM Fee", "sort_order": 5, "updated_at": NOW_ISO, "deleted": False},
    ]


def make_recurring(txs: list[dict]) -> list[dict]:
    # Auto-detect last_logged_cycle for 2026-12 cycle (2026-11-25..2026-12-24)
    def seen_in_dec(pred) -> str:
        return "2026-12" if any(tx["date"] >= "2026-11-25" and tx["date"] <= "2026-12-24" and pred(tx) for tx in txs) else ""

    return [
        {"id": "rec_mext", "title": "MEXT Stipend", "type": "income", "amount": 144000, "account_id": "acc_yucho_chk", "to_account_id": "", "category_id": "cat_salary", "subcategory": "MEXT Stipend", "bucket": "fixed", "tags": "mext", "day_of_month": 25, "note": "MEXT", "active": True, "last_logged_cycle": seen_in_dec(lambda t: t["type"] == "income" and t["amount"] >= 140000), "updated_at": NOW_ISO, "deleted": False},
        {"id": "rec_save", "title": "Monthly Savings", "type": "transfer", "amount": 50000, "account_id": "acc_yucho_chk", "to_account_id": "acc_yucho_sav", "category_id": "", "subcategory": "", "bucket": "", "tags": "savings", "day_of_month": 25, "note": "Auto save target", "active": True, "last_logged_cycle": seen_in_dec(lambda t: t["type"] == "transfer" and t["to_account_id"] == "acc_yucho_sav" and t["amount"] >= 50000), "updated_at": NOW_ISO, "deleted": False},
        {"id": "rec_rent", "title": "Rent", "type": "expense", "amount": 29500, "account_id": "acc_yucho_pay", "to_account_id": "", "category_id": "cat_household", "subcategory": "Rent", "bucket": "fixed", "tags": "", "day_of_month": 5, "note": "Rent", "active": True, "last_logged_cycle": seen_in_dec(lambda t: t["subcategory"] == "Rent"), "updated_at": NOW_ISO, "deleted": False},
        {"id": "rec_health", "title": "Health Insurance", "type": "expense", "amount": 2800, "account_id": "acc_yucho_pay", "to_account_id": "", "category_id": "cat_personal", "subcategory": "Health Insurance", "bucket": "fixed", "tags": "", "day_of_month": 24, "note": "Health insurance", "active": True, "last_logged_cycle": seen_in_dec(lambda t: t["subcategory"] == "Health Insurance"), "updated_at": NOW_ISO, "deleted": False},
        {"id": "rec_data", "title": "Mobile Data", "type": "expense", "amount": 3545, "account_id": "acc_yucho_pay", "to_account_id": "", "category_id": "cat_household", "subcategory": "Internet & Data", "bucket": "fixed", "tags": "", "day_of_month": 27, "note": "Data", "active": True, "last_logged_cycle": seen_in_dec(lambda t: t["subcategory"] == "Internet & Data"), "updated_at": NOW_ISO, "deleted": False},
        {"id": "rec_chatgpt", "title": "ChatGPT Plus", "type": "expense", "amount": 2860, "account_id": "acc_paypay_cc", "to_account_id": "", "category_id": "cat_education", "subcategory": "AI Subs", "bucket": "fixed", "tags": "ai", "day_of_month": 3, "note": "ChatGPT", "active": True, "last_logged_cycle": seen_in_dec(lambda t: "chatgpt" in (t["note"] or "").lower()), "updated_at": NOW_ISO, "deleted": False},
        {"id": "rec_gemini", "title": "Gemini", "type": "expense", "amount": 1280, "account_id": "acc_paypay_cc", "to_account_id": "", "category_id": "cat_education", "subcategory": "AI Subs", "bucket": "fixed", "tags": "ai", "day_of_month": 23, "note": "Gemini", "active": True, "last_logged_cycle": seen_in_dec(lambda t: "gemini" in (t["note"] or "").lower()), "updated_at": NOW_ISO, "deleted": False},
    ]


def make_settings() -> list[dict]:
    items = [
        ("cycle_start_day", "25"),
        ("theme", "light"),
        ("lang", "vi"),
        ("savings_goal_monthly", "50000"),
        ("savings_account_id", "acc_yucho_sav"),
        ("phd_fund_base", "135000"),
        ("phd_fund_ceiling", "264500"),
        ("phd_fund_combined", "304500"),
    ]
    return [{"key": k, "value": v, "updated_at": NOW_ISO} for k, v in items]


def ms_to_hhmm(ms_val) -> str:
    try:
        dt = datetime.fromtimestamp(int(ms_val) / 1000.0, tz=timezone(timedelta(hours=9)))
        return dt.strftime("%H:%M")
    except Exception:
        return "12:00"


def map_category(mm_cat: str, do_type: str, note: str) -> tuple[str, str, str, list[str]]:
    nl = (note or "").strip().lower()
    tags: list[str] = []
    bucket = "routine"

    if do_type == "0":
        if "mext" in nl or mm_cat == "Salary":
            return "cat_salary", "MEXT Stipend" if ("mext" in nl or not nl) else "Part-time", "fixed" if ("mext" in nl or not nl) else "routine", (["mext"] if ("mext" in nl or not nl) else [])
        if any(k in nl for k in ("cashback", "refund", "point")):
            return "cat_refund", "Cashback", "routine", tags
        return "cat_other_inc", "Misc", "routine", tags

    if mm_cat == "Em":
        tags.append("em")
        bucket = "special"
        if any(k in nl for k in ("bus", "train", "taxi")):
            return "cat_transport", "Public Transport", bucket, tags
        if any(k in nl for k in ("donut", "combini", "cafe", "eat", "food")):
            return "cat_food", "Eating out", bucket, tags
        if any(k in nl for k in ("drug", "clinic", "pharmacy")):
            return "cat_personal", "Pharmacy", bucket, tags
        return "cat_social", "Gift", bucket, tags

    if "fee" in nl or mm_cat == "Household > Fees":
        return "cat_fees", "ATM Fee" if "fee" in nl else "Paperwork", "routine", tags
    if mm_cat == "Household > Rent":
        return "cat_household", "Rent", "fixed", tags
    if mm_cat == "Household > Bills":
        if "gas" in nl:
            return "cat_household", "Gas", "fixed", tags
        if "water" in nl:
            return "cat_household", "Water", "fixed", tags
        if "electric" in nl:
            return "cat_household", "Electricity", "fixed", tags
        if "data" in nl:
            return "cat_household", "Internet & Data", "fixed", tags
        if "health insurance" in nl:
            return "cat_personal", "Health Insurance", "fixed", tags
        return "cat_household", "Supplies", "fixed", tags
    if mm_cat in ("Household > Products", "Household > Appliances", "Household > Kitchen & Toiletries"):
        return "cat_household", "Appliances" if "Appliances" in mm_cat else "Supplies", "routine", tags
    if mm_cat == "Food > Groceries":
        return "cat_food", "Groceries", "routine", tags
    if mm_cat == "Food > Eating out":
        return "cat_food", "Eating out", "routine", tags
    if mm_cat == "Food > Beverages":
        return "cat_food", "Drinks", "routine", tags
    if mm_cat == "Transport > Public Transport":
        return "cat_transport", "Public Transport", "routine", tags
    if mm_cat == "Education":
        is_ai = any(k in nl for k in ("chatgpt", "gemini", "claude", "openai"))
        return "cat_education", "AI Subs" if is_ai else "Research", "fixed" if is_ai else "routine", (["ai"] if is_ai else [])
    if mm_cat == "Hobbies":
        return "cat_hobbies", "Travel" if "travel" in nl else "Entertainment", "special" if "travel" in nl else "routine", (["travel"] if "travel" in nl else [])
    if mm_cat == "Gift":
        return "cat_social", "Gift", "special", tags
    if mm_cat == "Apparel > Clothing":
        return "cat_personal", "Clothing", "routine", tags
    if mm_cat == "Apparel > Haircut":
        return "cat_personal", "Haircut", "routine", tags
    if mm_cat == "Apparel > Laundry":
        return "cat_personal", "Laundry", "routine", tags
    if mm_cat == "Health > Gym":
        return "cat_personal", "Gym", "fixed", tags
    if mm_cat == "Other":
        if not nl:
            return "cat_other_exp", "Needs Review", "special", ["needs-review"]
        return "cat_other_exp", "Misc", "routine", tags

    if any(k in nl for k in FIXED_KEYWORDS):
        bucket = "fixed"
    return "cat_other_exp", "Misc", bucket, tags


def migrate(src_path: Path, out_dir: Path) -> None:
    conn = sqlite3.connect(str(src_path))
    conn.row_factory = sqlite3.Row
    cur = conn.cursor()

    assets_raw = {r["uid"]: r["NIC_NAME"] for r in cur.execute("SELECT uid, NIC_NAME FROM ASSETS")}
    cats_raw = {}
    for r in cur.execute("SELECT * FROM ZCATEGORY"):
        d = dict(r)
        cats_raw[str(d["ID"])] = d
        if d.get("uid"):
            cats_raw[str(d["uid"])] = d

    def mm_cat_name(uid_val) -> str:
        if not uid_val:
            return ""
        u = str(uid_val)
        if u == "-4":
            return "Modified Bal."
        d = cats_raw.get(u)
        if not d:
            return ""
        p = str(d.get("pUid") or "")
        if p and p != "0" and p in cats_raw:
            return f"{cats_raw[p]['NAME']} > {d['NAME']}"
        return d["NAME"]

    rows = list(cur.execute("SELECT * FROM INOUTCOME WHERE IS_DEL = 0 ORDER BY WDATE ASC, ZDATE ASC, AID ASC"))

    raw_bal: dict[str, int] = defaultdict(int)
    for r in rows:
        v2_acc = ACC_MAP.get(assets_raw.get(r["assetUid"], ""))
        if not v2_acc:
            continue
        amt = int(round(float(r["AMOUNT_ACCOUNT"] or r["ZMONEY"] or 0)))
        dt = r["DO_TYPE"]
        if dt in ("0", "4", "7"):
            raw_bal[v2_acc] += amt
        elif dt in ("1", "3", "8"):
            raw_bal[v2_acc] -= amt

    expected_v2_bal = {
        acc_id: (-bal if acc_id in LIABILITY_ACCS else bal)
        for acc_id, bal in raw_bal.items()
    }

    init_bal: dict[str, int] = defaultdict(int)
    txs: list[dict] = []
    tax_queue: list[tuple[str, str, int, str]] = []

    trf_out = [r for r in rows if r["DO_TYPE"] == "3"]
    trf_in_by_txuid = {
        (r["txUidTrans"] or "").strip(): r
        for r in rows if r["DO_TYPE"] == "4" and (r["txUidTrans"] or "").strip()
    }
    trf_in_unpaired = [r for r in rows if r["DO_TYPE"] == "4"]
    used_in_uids = set()

    stats = {
        "raw_rows": len(rows), "opening_folded": 0, "reconcile_rows": 0,
        "tax_merged": 0, "tax_standalone": 0, "em_reassigned": 0,
        "transfers_paired": 0, "needs_review": 0,
    }

    for rout in trf_out:
        from_acc = ACC_MAP.get(assets_raw.get(rout["assetUid"], ""))
        to_acc = ACC_MAP.get(assets_raw.get(rout["toAssetUid"], ""))
        amt = int(round(float(rout["AMOUNT_ACCOUNT"] or rout["ZMONEY"] or 0)))
        paired = trf_in_by_txuid.get(rout["uid"])
        if not paired:
            for rin in trf_in_unpaired:
                if rin["uid"] in used_in_uids:
                    continue
                if rin["WDATE"] == rout["WDATE"] and int(round(float(rin["AMOUNT_ACCOUNT"] or rin["ZMONEY"] or 0))) == amt and ACC_MAP.get(assets_raw.get(rin["assetUid"], "")) == to_acc:
                    paired = rin
                    break
        if paired:
            used_in_uids.add(paired["uid"])
        if not from_acc or not to_acc:
            continue
        note = (rout["ZCONTENT"] or "").strip()
        tags = ["reconcile-legacy"] if "diff" in note.lower() else []
        if from_acc == "acc_yucho_chk" and to_acc == "acc_yucho_sav" and not note:
            note = "Transfer → Savings"
        if to_acc == "acc_suica" and not note:
            note = "Cash → Suica"
        txs.append({
            "id": f"tx_mm_{rout['AID']}", "date": rout["WDATE"], "time": ms_to_hhmm(rout["ZDATE"]),
            "type": "transfer", "amount": amt, "account_id": from_acc, "to_account_id": to_acc,
            "category_id": "", "subcategory": "", "bucket": "", "tags": ",".join(tags),
            "note": note, "updated_at": NOW_ISO, "deleted": False,
        })
        stats["transfers_paired"] += 1

    leftover_in = [r for r in trf_in_unpaired if r["uid"] not in used_in_uids]
    if leftover_in:
        raise RuntimeError(f"Unpaired transfer-in rows: {len(leftover_in)}")

    for r in rows:
        dt = r["DO_TYPE"]
        if dt in ("3", "4"):
            continue
        acc_id = ACC_MAP.get(assets_raw.get(r["assetUid"], ""))
        if not acc_id:
            continue
        amt = int(round(float(r["AMOUNT_ACCOUNT"] or r["ZMONEY"] or 0)))
        cat_name = mm_cat_name(r["ctgUid"])
        note = (r["ZCONTENT"] or "").strip()
        is_liab = acc_id in LIABILITY_ACCS
        is_diff = (dt in ("7", "8")) or (str(r["ctgUid"]) == "-4") or ("diff" in note.lower())

        if r["WDATE"] == "2026-04-27" and dt == "7" and cat_name == "Modified Bal.":
            init_bal[acc_id] += (-amt if is_liab else amt)
            stats["opening_folded"] += 1
            continue

        if is_diff:
            signed = (-amt if is_liab else amt) if dt in ("0", "7") else (amt if is_liab else -amt)
            tags = ["reconcile-legacy"] + (["em"] if cat_name == "Em" else [])
            txs.append({
                "id": f"tx_mm_{r['AID']}", "date": r["WDATE"], "time": ms_to_hhmm(r["ZDATE"]),
                "type": "reconcile", "amount": signed, "account_id": acc_id, "to_account_id": "",
                "category_id": "", "subcategory": "", "bucket": "", "tags": ",".join(tags),
                "note": note or "Difference (legacy)", "updated_at": NOW_ISO, "deleted": False,
            })
            stats["reconcile_rows"] += 1
            continue

        if dt == "1" and note.lower() == "tax":
            tax_queue.append((r["WDATE"], acc_id, amt, str(r["AID"])))
            continue

        v2_type = "income" if dt == "0" else "expense"
        cat_id, subcat, bucket, tags = map_category(cat_name, dt, note)
        if cat_name == "Em":
            stats["em_reassigned"] += 1
        if "needs-review" in tags:
            stats["needs_review"] += 1
            note = "Unlabelled cash spend (legacy Aug)"
        if not note and v2_type == "income" and cat_id == "cat_salary":
            note = "MEXT" if amt >= 140000 else "Extra / Income"
        if not note and cat_id == "cat_household" and subcat == "Rent":
            note = "Rent"

        txs.append({
            "id": f"tx_mm_{r['AID']}", "date": r["WDATE"], "time": ms_to_hhmm(r["ZDATE"]),
            "type": v2_type, "amount": amt, "account_id": acc_id, "to_account_id": "",
            "category_id": cat_id, "subcategory": subcat, "bucket": bucket, "tags": ",".join(tags),
            "note": note, "updated_at": NOW_ISO, "deleted": False,
        })

    for t_date, t_acc, t_amt, t_aid in tax_queue:
        target = next((tx for tx in txs if tx["date"] == t_date and tx["account_id"] == t_acc and tx["type"] == "expense" and tx["category_id"] == "cat_food" and tx["subcategory"] == "Groceries"), None)
        if not target:
            target = next((tx for tx in txs if tx["date"] == t_date and tx["account_id"] == t_acc and tx["type"] == "expense" and tx["category_id"] == "cat_food"), None)
        if target:
            target["amount"] += t_amt
            tset = [x for x in (target["tags"] or "").split(",") if x]
            if "tax-merged" not in tset:
                tset.append("tax-merged")
            target["tags"] = ",".join(tset)
            stats["tax_merged"] += 1
        else:
            txs.append({
                "id": f"tx_mm_{t_aid}", "date": t_date, "time": "12:00",
                "type": "expense", "amount": t_amt, "account_id": t_acc, "to_account_id": "",
                "category_id": "cat_food", "subcategory": "Groceries", "bucket": "routine",
                "tags": "tax-merged", "note": "Grocery tax (legacy)", "updated_at": NOW_ISO, "deleted": False,
            })
            stats["tax_standalone"] += 1

    txs.sort(key=lambda x: (x["date"], x["time"], x["id"]))
    accounts = make_accounts(init_bal)
    recurring = make_recurring(txs)
    dataset = {
        "Transactions": txs,
        "Accounts": accounts,
        "Categories": make_categories(),
        "Budgets": make_budgets(),
        "Templates": make_templates(),
        "Recurring": recurring,
        "Settings": make_settings(),
    }

    # Verify exact parity
    v2_bal = {a["id"]: int(a["initial_balance"]) for a in accounts}
    for tx in txs:
        amt, f, to = int(tx["amount"]), tx["account_id"], tx["to_account_id"]
        if tx["type"] == "expense":
            v2_bal[f] += amt if f in LIABILITY_ACCS else -amt
        elif tx["type"] == "income":
            v2_bal[f] += -amt if f in LIABILITY_ACCS else amt
        elif tx["type"] == "transfer":
            v2_bal[f] += amt if f in LIABILITY_ACCS else -amt
            v2_bal[to] += -amt if to in LIABILITY_ACCS else amt
        elif tx["type"] == "reconcile":
            v2_bal[f] += amt

    print("=== MIGRATION SUMMARY (v2.1 JPY-Only) ===")
    print(f"  source              : {src_path.name}")
    print(f"  date_range          : {txs[0]['date']} .. {txs[-1]['date']}")
    for k, v in stats.items():
        print(f"  {k:20s}: {v}")
    print(f"  final_tx_count      : {len(txs)}")

    clean_inc = sum(tx["amount"] for tx in txs if tx["type"] == "income")
    clean_exp = sum(tx["amount"] for tx in txs if tx["type"] == "expense")
    living_exp = sum(tx["amount"] for tx in txs if tx["type"] == "expense" and tx["bucket"] != "special")
    special_exp = sum(tx["amount"] for tx in txs if tx["type"] == "expense" and tx["bucket"] == "special")
    print(f"\n=== CLEAN TOTALS (excl. reconcile & transfer) ===")
    print(f"  Income              : ¥{clean_inc:>10,}")
    print(f"  Expense (all)       : ¥{clean_exp:>10,}  (Living: ¥{living_exp:,} | Special: ¥{special_exp:,})")
    print(f"  Net Savings         : ¥{clean_inc - clean_exp:>10,}")

    print("\n=== ACCOUNT BALANCE PARITY CHECK ===")
    for a in accounts:
        aid = a["id"]
        exp_v, got_v = expected_v2_bal.get(aid, 0), v2_bal.get(aid, 0)
        if got_v != exp_v:
            raise RuntimeError(f"Mismatch on {aid}: expected {exp_v} got {got_v}")
        print(f"  {aid:14s} ({a['name']:18s}): ¥{got_v:>9,} | OK")

    print("\n=== RECURRING 2026-12 CYCLE STATUS ===")
    for r in recurring:
        print(f"  {r['title']:18s}: last_logged={r['last_logged_cycle'] or '(due)'}")

    out_dir.mkdir(parents=True, exist_ok=True)
    csv_dir = out_dir / "csv"
    csv_dir.mkdir(parents=True, exist_ok=True)
    # Remove legacy migrated_v2.json if present to avoid confusion
    (out_dir / "migrated_v2.json").unlink(missing_ok=True)
    json_path = out_dir / "migrated_v2_jpy.json"
    json_path.write_text(json.dumps(dataset, ensure_ascii=False, indent=2), encoding="utf-8")

    schemas = {
        "Transactions": ["id", "date", "time", "type", "amount", "account_id", "to_account_id", "category_id", "subcategory", "bucket", "tags", "note", "updated_at", "deleted"],
        "Accounts": ["id", "group", "name", "initial_balance", "sort_order", "archived", "updated_at"],
        "Categories": ["id", "type", "name", "subcategories_csv", "color", "icon", "sort_order", "archived", "updated_at"],
        "Budgets": ["id", "cycle_key", "category_id", "limit_amount", "updated_at", "deleted"],
        "Templates": ["id", "title", "type", "amount", "account_id", "to_account_id", "category_id", "subcategory", "bucket", "tags", "note", "sort_order", "updated_at", "deleted"],
        "Recurring": ["id", "title", "type", "amount", "account_id", "to_account_id", "category_id", "subcategory", "bucket", "tags", "day_of_month", "note", "active", "last_logged_cycle", "updated_at", "deleted"],
        "Settings": ["key", "value", "updated_at"],
    }
    for tbl, cols in schemas.items():
        with (csv_dir / f"{tbl}.csv").open("w", encoding="utf-8", newline="") as f:
            w = csv.DictWriter(f, fieldnames=cols)
            w.writeheader()
            for rec in dataset[tbl]:
                w.writerow({c: ("TRUE" if rec.get(c) is True else ("FALSE" if rec.get(c) is False else rec.get(c, ""))) for c in cols})

    print(f"\nWrote {json_path} and 7 JPY-only CSVs in {csv_dir}")


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("src", type=Path)
    ap.add_argument("--out-dir", type=Path, default=Path("00_System/money-tracker/data"))
    args = ap.parse_args()
    migrate(args.src, args.out_dir)
