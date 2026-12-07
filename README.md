# Kiasu Ledger

**Every cent, checked. Nothing leaves your device.**

Kiasu Ledger turns Singapore bank statement PDFs (DBS/POSB, OCBC, UOB and more to come) into a clean ledger you can export to CSV or [Actual Budget](https://actualbudget.org/).

> Status: early development. Nothing to install yet.

## How it works

- **Statements stay on your device.** PDFs are read in your browser, or in the app on your phone. There is no server, no account and no upload.
- **Every statement is balance-checked.** Opening balance plus every transaction must equal the closing balance, to the cent. If it doesn't add up, you'll see it. Nothing is hidden.
- **Nothing ever gets in your way.** No ads, no pop-ups, no trackers, no analytics, no nag screens.
- **Open source,** so anyone can check all of the above.

AI is optional:
- A small on-device model can help with statement layouts the built-in readers don't recognise.
- If you choose to, you can connect your own AI provider key. The app asks first, every time, and sends text only, never the PDF.

## Roadmap

1. Core ledger logic: amounts, balance check, CSV export
2. Readers for DBS/POSB, OCBC and UOB statements, tested on synthetic sample statements
3. Installable web app
4. Optional on-device AI fallback and bring-your-own AI key
5. Android app

## Contributing

Please never attach a real bank statement to an issue or pull request. If a layout isn't supported, describe it or share a version with every name, number and amount replaced.

## Support

Kiasu Ledger is free and always will be. If it saves you time, you can buy me a coffee on [Ko-fi](https://ko-fi.com/greatjedi). Tips are entirely optional and unlock nothing.

## Credits

Kiasu Ledger's bank statement readers build on the layout research and parsing logic of [monopoly](https://github.com/benjamin-awd/monopoly) by benjamin-awd, licensed under AGPL-3.0. Thank you.

## License

[AGPL-3.0](LICENSE). You are free to use, study, change and share Kiasu Ledger. If you distribute a changed version, or run one as an online service, you must share its source code under the same licence.
