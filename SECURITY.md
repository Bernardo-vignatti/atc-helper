# Security

## Model

ATC-Helper opens no network port. It has no accounts and no analytics.

- It connects to Aurora on this PC, through Aurora's own third-party port. A fixed list of commands is allowed, all of them reads, plus one that centers your own screen on the flight you clicked.
- On the internet it only reads public data from IVAO and NOAA, and checks GitHub for new versions. If you add an AISWEB key, it also reads NOTAMs from DECEA.
- Your VID, notes and templates stay on the PC. The VID is never sent anywhere.
- The AISWEB key is encrypted by Windows. If encryption is not available, it is not saved.
- Updates come from this repository's releases and are checked against their SHA-512 before installing.
- The installer is not code-signed. Download it only from the releases page.

## Reporting a problem

Open an issue without exploitable details asking for a private contact, or use GitHub's [private vulnerability reporting](https://github.com/Bernardo-vignatti/atc-helper/security/advisories/new).
