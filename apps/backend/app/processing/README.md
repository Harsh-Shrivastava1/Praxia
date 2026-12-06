# Processing Pipelines (`app/processing/`)

Deterministic computation, extraction, and rendering engines executed primarily by background workers:

- `documents/`: PyMuPDF, python-docx, OpenPyXL, Tesseract OCR, Unstructured extraction, and chunking.
- `datasets/`: Pandas, NumPy, DuckDB, Scikit-learn, and Plotly figure specification generators.
- `research/`: Web content extraction, source normalization, and citation grounding helpers.
- `reports/`: PDF, Excel (`.xlsx`), and CSV report compilation engines.

> **Important Technical Rule:** Numerical and statistical calculations in `datasets/` must use deterministic Python analytical libraries—never delegate raw arithmetic to an LLM.
