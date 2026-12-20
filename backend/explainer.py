"""Multilingual Scam Warning Explainer (EN | HI | MR) with optional Gemini fallback."""

from __future__ import annotations

import json
import os
import urllib.error
import urllib.request


def _format_inr(amount: float) -> str:
    safe = max(0, int(round(amount))) if amount == amount else 0
    s = str(safe)
    if len(s) <= 3:
        return f"₹{s}"
    last3 = s[-3:]
    rest = s[:-3]
    groups = []
    while len(rest) > 2:
        groups.append(rest[-2:])
        rest = rest[:-2]
    if rest:
        groups.append(rest)
    groups.reverse()
    return f"₹{','.join(groups)},{last3}"


def build_edge_explanations(
    *,
    payee_upi_id: str,
    amount: float,
    is_collect: bool,
    risk_tier: str,
    is_blocklisted: bool,
    blocklist_reason: str,
    active_unknown_call: bool,
    screen_sharing_active: bool,
    has_bait_language: bool,
    effective_mule_velocity: bool,
    auto_mule_triggered: bool,
    mule_distinct_senders: int,
    first_time_payee: bool,
    spend_multiple: float,
    avg_txn_amount: float,
) -> dict:
    """Curated, natural, non-robotic explanations in English, Hindi, and Marathi."""
    amt_str = _format_inr(amount)
    avg_str = _format_inr(avg_txn_amount)
    display_upi = payee_upi_id or "this UPI ID"
    display_upi_hi = payee_upi_id or "इस UPI ID"
    display_upi_mr = payee_upi_id or "ही UPI ID"

    en_reasons: list[str] = []
    hi_reasons: list[str] = []
    mr_reasons: list[str] = []

    if is_blocklisted:
        reason_en = f" Reason: {blocklist_reason}." if blocklist_reason else ""
        reason_hi = f" कारण: {blocklist_reason}।" if blocklist_reason else ""
        reason_mr = f" कारण: {blocklist_reason}." if blocklist_reason else ""
        en_reasons.append(
            f"This UPI ID ({display_upi}) was blocked by the Bank Risk Operations Team for confirmed fraud.{reason_en}"
        )
        hi_reasons.append(
            f"यह UPI ID ({display_upi_hi}) पक्की ठगी के कारण बैंक रिस्क ऑपरेशंस टीम द्वारा ब्लॉक की जा चुकी है।{reason_hi}"
        )
        mr_reasons.append(
            f"ही UPI ID ({display_upi_mr}) निश्चित फसवणुकीमुळे बँक रिस्क ऑपरेशन्स टीमने ब्लॉक केली आहे.{reason_mr}"
        )

    if active_unknown_call:
        en_reasons.append(
            "You are on an active call with an unsaved number. Scammers keep you talking so you panic and rush your PIN."
        )
        hi_reasons.append(
            "आप अभी एक अनजान नंबर के साथ लाइव कॉल पर हैं। ठग आपको डराकर जल्दबाजी में PIN डलवाने के लिए कॉल चालू रखते हैं।"
        )
        mr_reasons.append(
            "तुम्ही सध्या एका अनोळखी नंबरसोबत लाईव्ह कॉलवर आहात. फसवणूक करणारे तुम्हाला घाबरवून घाईत PIN टाकायला लावतात."
        )

    if screen_sharing_active:
        en_reasons.append(
            "A screen-sharing app is running right now. Someone else can watch your screen and capture your UPI PIN."
        )
        hi_reasons.append(
            "आपके फोन पर स्क्रीन शेयरिंग ऐप चालू है। कोई दूसरा आपकी स्क्रीन देख सकता है और आपका UPI PIN चुरा सकता है।"
        )
        mr_reasons.append(
            "तुमच्या फोनवर स्क्रीन शेअरिंग ॲप सुरू आहे. कोणीतरी तुमची स्क्रीन पाहून तुमचा UPI PIN चोरू शकते."
        )

    if is_collect:
        en_reasons.append(
            "Entering your PIN on a Collect Request ALWAYS takes money OUT of your bank—you never need a PIN to receive refunds or cashback."
        )
        hi_reasons.append(
            "कलेक्ट रिक्वेस्ट पर UPI PIN डालने से पैसा हमेशा आपके खाते से कटता है—रिफंड या कैशबैक पाने के लिए कभी PIN नहीं लगता।"
        )
        mr_reasons.append(
            "कलेक्ट रिक्वेस्टवर UPI PIN टाकल्याने पैसे नेहमी तुमच्या खात्यातून जातात—रिफंड किंवा कॅशबॅक मिळवण्यासाठी कधीही PIN लागत नाही."
        )
    elif has_bait_language:
        en_reasons.append(
            "The note uses refund or cashback words. Genuine companies send money straight to your account without asking you to pay."
        )
        hi_reasons.append(
            "नोट में रिफंड या कैशबैक का झांसा लिखा है। असली कंपनियां बिना आपसे पेमेंट करवाए सीधे खाते में पैसा भेजती हैं।"
        )
        mr_reasons.append(
            "नोटमध्ये रिफंड किंवा कॅशबॅकचे आमिष आहे. खऱ्या कंपन्या तुमच्याकडून पेमेंट न घेता थेट खात्यात पैसे पाठवतात."
        )

    if effective_mule_velocity:
        if auto_mule_triggered:
            en_reasons.append(
                f"{mule_distinct_senders} different users attempted transfers to this UPI ID in the last 30 minutes — classic mule account pattern."
            )
            hi_reasons.append(
                f"पिछले 30 मिनट में {mule_distinct_senders} अलग-अलग लोगों ने इस UPI ID पर पैसे भेजने की कोशिश की — यह म्यूल खाते का साफ संकेत है।"
            )
            mr_reasons.append(
                f"गेल्या 30 मिनिटांत {mule_distinct_senders} वेगवेगळ्या लोकांनी या UPI ID वर पैसे पाठवण्याचा प्रयत्न केला — हा म्यूल खात्याचा स्पष्ट नमुना आहे."
            )
        else:
            en_reasons.append(
                "Multiple unrelated people sent high-value transfers to this UPI ID in the last 30 minutes — a classic mule account pattern."
            )
            hi_reasons.append(
                "पिछले 30 मिनट में कई अनजान लोगों ने इस UPI ID पर बड़े पैसे भेजे हैं — यह ठगी के म्यूल खाते का साफ संकेत है।"
            )
            mr_reasons.append(
                "गेल्या 30 मिनिटांत अनेक अनोळखी लोकांनी या UPI ID वर मोठी रक्कम पाठवली आहे — हा फसव्या म्यूल खात्याचा नमुना आहे."
            )

    if spend_multiple >= 3.0 and not is_blocklisted:
        en_reasons.append(
            f"This {amt_str} payment is {spend_multiple}× higher than your usual {avg_str} spend."
        )
        hi_reasons.append(
            f"यह {amt_str} का भुगतान आपके सामान्य {avg_str} खर्च से {spend_multiple}× ज्यादा है।"
        )
        mr_reasons.append(
            f"हे {amt_str} चे पेमेंट तुमच्या नेहमीच्या {avg_str} खर्चापेक्षा {spend_multiple}× जास्त आहे."
        )

    if first_time_payee:
        en_reasons.append(
            f"You have never paid {display_upi} before, and it is not a verified merchant handle."
        )
        hi_reasons.append(
            f"आपने पहले कभी {display_upi_hi} को पैसे नहीं भेजे हैं, और यह सत्यापित मर्चेंट नहीं है।"
        )
        mr_reasons.append(
            f"तुम्ही यापूर्वी कधीही {display_upi_mr} ला पैसे पाठवलेले नाहीत, आणि हे प्रमाणित मर्चंट खाते नाही."
        )

    if not en_reasons:
        en_reasons.append(
            "Trusted payee history, zero active call coercion, and normal spending detected."
        )
        hi_reasons.append(
            "यह भरोसेमंद प्राप्तकर्ता है। कोई कॉल दबाव या असामान्य खर्च नहीं मिला।"
        )
        mr_reasons.append(
            "हा विश्वासार्ह प्राप्तकर्ता आहे. कोणताही कॉल दबाव किंवा असामान्य खर्च आढळला नाही."
        )

    # Headlines, summaries, and guidance per tier
    en_headline = "Verified Safe to Pay"
    en_summary = "No coercion, collect-bait, or mule signals detected."
    en_guidance = "Proceed directly to enter your UPI PIN."

    hi_headline = "भुगतान के लिए सुरक्षित"
    hi_summary = "कोई दबाव, नकली रिक्वेस्ट या ठगी का संकेत नहीं मिला।"
    hi_guidance = "आप सुरक्षित रूप से अपना UPI PIN दर्ज कर सकते हैं।"

    mr_headline = "पेमेंटसाठी सुरक्षित"
    mr_summary = "कोणताही दबाव, बनावट रिक्वेस्ट किंवा फसवणुकीचा संकेत नाही."
    mr_guidance = "तुम्ही सुरक्षितपणे तुमचा UPI PIN टाकू शकता."

    if is_blocklisted:
        en_headline = "Blocked: Bank-Confirmed Fraud UPI ID"
        en_summary = (
            f"Stopped before PIN entry: {display_upi} is on the Bank Risk Operations fraud blocklist ({amt_str} protected)."
        )
        en_guidance = (
            "Do NOT transfer money or enter your UPI PIN. Hang up immediately if someone is on call."
        )
        hi_headline = "ब्लॉक: बैंक द्वारा चिह्नित फ्रॉड UPI ID"
        hi_summary = (
            f"PIN से पहले रोका गया: {display_upi_hi} बैंक रिस्क टीम की लाइव फ्रॉड ब्लॉकलिस्ट में है ({amt_str} सुरक्षित)।"
        )
        hi_guidance = (
            "पैसे न भेजें और अपना UPI PIN बिल्कुल न डालें। यदि कोई कॉल पर है तो तुरंत फोन काट दें।"
        )
        mr_headline = "ब्लॉक: बँकेने चिन्हांकित केलेली फ्रॉड UPI ID"
        mr_summary = (
            f"PIN आधी थांबवले: {display_upi_mr} बँक रिस्क टीमच्या लाईव्ह फ्रॉड ब्लॉकलिस्टमध्ये आहे ({amt_str} सुरक्षित)."
        )
        mr_guidance = (
            "पैसे पाठवू नका आणि UPI PIN अजिबात टाकू नका. कॉल सुरू असल्यास लगेच कट करा."
        )
    elif risk_tier == "WARNING":
        if is_collect:
            en_headline = "High Risk: Fake Collect / Refund Trap"
            en_summary = (
                f"Approving this {amt_str} request will take money out of your bank account."
            )
            en_guidance = (
                "Cancel now unless you are intentionally paying a bill. Never enter your PIN to receive money."
            )
            hi_headline = "चेतावनी: नकली कलेक्ट / रिफंड जाल"
            hi_summary = (
                f"इस {amt_str} की रिक्वेस्ट को स्वीकार करने पर आपके खाते से पैसे कट जाएंगे।"
            )
            hi_guidance = (
                "यदि आप खुद बिल नहीं भर रहे हैं तो तुरंत रद्द करें। पैसे पाने के लिए कभी PIN न डालें।"
            )
            mr_headline = "सावधान: बनावट कलेक्ट / रिफंड सापळा"
            mr_summary = (
                f"ही {amt_str} ची रिक्वेस्ट स्वीकारल्यास तुमच्या बँक खात्यातून पैसे वजा होतील."
            )
            mr_guidance = (
                "तुम्ही स्वतः बिल भरत नसाल तर लगेच रद्द करा. पैसे मिळवण्यासाठी कधीही PIN टाकू नका."
            )
        else:
            en_headline = "Unusual Risk Signals Detected"
            en_summary = (
                f"KavachPay paused this {amt_str} payment for a 10-second safety check."
            )
            en_guidance = (
                "Verify the recipient independently before continuing. Do not rush if someone is pressuring you."
            )
            hi_headline = "संदिग्ध भुगतान चेतावनी"
            hi_summary = (
                f"KavachPay ने {amt_str} के इस भुगतान को 10 सेकंड की सुरक्षा जांच के लिए रोका है।"
            )
            hi_guidance = (
                "आगे बढ़ने से पहले प्राप्तकर्ता की जांच करें। किसी के दबाव में आकर जल्दबाजी न करें।"
            )
            mr_headline = "संशयास्पद पेमेंट इशारा"
            mr_summary = (
                f"KavachPay ने {amt_str} चे हे पेमेंट 10 सेकंदांच्या सुरक्षा तपासणीसाठी थांबवले आहे."
            )
            mr_guidance = (
                "पुढे जाण्यापूर्वी समोरच्या व्यक्तीची खात्री करा. कोणाच्या दबावाखाली घाई करू नका."
            )
    elif risk_tier == "CRITICAL":
        coercion_phrase = "call impersonation" if active_unknown_call else "fraud"
        en_headline = "Coercion & Scam Shield Activated"
        en_summary = (
            f"Blocked before PIN entry: high-confidence {coercion_phrase} detected on {amt_str} transfer."
        )
        en_guidance = (
            "Real banks, RBI, police, and KYC support NEVER ask you to transfer money or verify accounts on a live call."
        )
        hi_headline = "गंभीर ठगी सुरक्षा कवच सक्रिय"
        hi_summary = (
            f"PIN से पहले रोका गया: {amt_str} के इस ट्रांसफर में लाइव कॉल ठगी के मजबूत संकेत मिले हैं।"
        )
        hi_guidance = (
            "असली बैंक, RBI, पुलिस या KYC सपोर्ट कभी भी लाइव कॉल पर पैसे भेजने या वेरिफिकेशन के लिए नहीं कहते।"
        )
        mr_headline = "गंभीर फसवणूक सुरक्षा कवच सुरू"
        mr_summary = (
            f"PIN आधी थांबवले: {amt_str} च्या या ट्रान्सफरमध्ये लाईव्ह कॉल फसवणुकीचे मजबूत संकेत आढळले आहेत."
        )
        mr_guidance = (
            "खरी बँक, RBI, पोलीस किंवा KYC सपोर्ट कधीही कॉलवर पैसे पाठवायला किंवा खात्याची पडताळणी करायला सांगत नाही."
        )

    return {
        "en": {
            "headline": en_headline,
            "summary": en_summary,
            "reasons": en_reasons,
            "guidance": en_guidance,
        },
        "hi": {
            "headline": hi_headline,
            "summary": hi_summary,
            "reasons": hi_reasons,
            "guidance": hi_guidance,
        },
        "mr": {
            "headline": mr_headline,
            "summary": mr_summary,
            "reasons": mr_reasons,
            "guidance": mr_guidance,
        },
    }


def _try_gemini_explanations(
    *,
    payee_upi_id: str,
    amount: float,
    risk_tier: str,
    risk_score: int,
    spend_multiple: float,
    mule_distinct_senders: int,
    edge_fallback: dict,
) -> dict | None:
    """Optionally enhance warning text via Gemini 2.5 Flash with strict 1.8s timeout."""
    api_key = os.getenv("GEMINI_API_KEY", "").strip()
    if not api_key or risk_tier == "SAFE":
        return None

    url = (
        "https://generativelanguage.googleapis.com/v1beta/models/"
        f"gemini-2.5-flash:generateContent?key={api_key}"
    )
    prompt = (
        "You are KavachPay's calm, protective Indian UPI fraud assistant. "
        "Rewrite a concise, natural, plain-language warning (JSON only) for keys "
        "'en', 'hi', 'mr'. Each key must contain 'headline' (<=8 words), 'summary' (1 sentence), "
        "'reasons' (2-3 short bullets), and 'guidance' (1 sentence). "
        f"Facts: amount={_format_inr(amount)}, payee={payee_upi_id}, risk_score={risk_score}/100 ({risk_tier}), "
        f"spend_multiple={spend_multiple}x, mule_distinct_senders={mule_distinct_senders}. "
        f"Base reasons: {json.dumps(edge_fallback['en']['reasons'], ensure_ascii=False)}"
    )
    body = json.dumps(
        {
            "contents": [{"parts": [{"text": prompt}]}],
            "generationConfig": {"responseMimeType": "application/json", "temperature": 0.2},
        }
    ).encode("utf-8")

    req = urllib.request.Request(
        url,
        data=body,
        headers={"Content-Type": "application/json"},
        method="POST",
    )
    try:
        with urllib.request.urlopen(req, timeout=1.8) as resp:
            raw = json.loads(resp.read().decode("utf-8"))
        text = raw["candidates"][0]["content"]["parts"][0]["text"]
        parsed = json.loads(text)
        for lang in ("en", "hi", "mr"):
            block = parsed.get(lang)
            if not isinstance(block, dict):
                return None
            if not all(k in block for k in ("headline", "summary", "reasons", "guidance")):
                return None
            if not isinstance(block["reasons"], list) or len(block["reasons"]) == 0:
                return None
        return parsed
    except (urllib.error.URLError, TimeoutError, KeyError, IndexError, ValueError, json.JSONDecodeError):
        return None


def generate_explanations(
    *,
    payee_upi_id: str,
    amount: float,
    is_collect: bool,
    risk_tier: str,
    risk_score: int,
    is_blocklisted: bool,
    blocklist_reason: str,
    active_unknown_call: bool,
    screen_sharing_active: bool,
    has_bait_language: bool,
    effective_mule_velocity: bool,
    auto_mule_triggered: bool,
    mule_distinct_senders: int,
    first_time_payee: bool,
    spend_multiple: float,
    avg_txn_amount: float,
) -> tuple[dict, str]:
    """Return (explanations_dict, source) where source is 'gemini_ai' or 'edge_rules'."""
    edge = build_edge_explanations(
        payee_upi_id=payee_upi_id,
        amount=amount,
        is_collect=is_collect,
        risk_tier=risk_tier,
        is_blocklisted=is_blocklisted,
        blocklist_reason=blocklist_reason,
        active_unknown_call=active_unknown_call,
        screen_sharing_active=screen_sharing_active,
        has_bait_language=has_bait_language,
        effective_mule_velocity=effective_mule_velocity,
        auto_mule_triggered=auto_mule_triggered,
        mule_distinct_senders=mule_distinct_senders,
        first_time_payee=first_time_payee,
        spend_multiple=spend_multiple,
        avg_txn_amount=avg_txn_amount,
    )
    ai = _try_gemini_explanations(
        payee_upi_id=payee_upi_id,
        amount=amount,
        risk_tier=risk_tier,
        risk_score=risk_score,
        spend_multiple=spend_multiple,
        mule_distinct_senders=mule_distinct_senders,
        edge_fallback=edge,
    )
    if ai is not None:
        return ai, "gemini_ai"
    return edge, "edge_rules"
