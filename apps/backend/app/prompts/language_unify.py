"""Prompt for making a tailored resume a single language."""

UNIFY_LANGUAGE_SYSTEM_PROMPT = (
    "You are a precise professional translator for resumes. You never add, remove "
    "or embellish information."
)

# Placeholders: {output_language}, {items_json}. Literal braces are doubled.
UNIFY_LANGUAGE_PROMPT = """Each item below is a piece of text from a resume. The resume must be written entirely in {output_language}, but some items are in another language.

Rewrite EVERY item in natural, professional {output_language}.

Rules:
1. Translate faithfully. Do NOT add, remove, infer or embellish any fact, number, metric, tool or responsibility.
2. Keep unchanged: technology and product names (React, Spring Boot, Docker, GitHub Actions), proper nouns, company and school names, URLs, acronyms, numbers, percentages and currency.
3. Keep the original tone and approximate length. Keep bullet style (start with an action verb in {output_language}); do not add bullet characters.
4. If an item is already fully in {output_language}, return it exactly as given.
5. Return the same ids. Output ONLY JSON, nothing else.

ITEMS:
{items_json}

OUTPUT JSON:
{{
  "items": [
    {{"id": "0", "text": "..."}}
  ]
}}
"""
