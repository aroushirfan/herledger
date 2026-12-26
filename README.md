# HerLedger

A private savings notebook for women, in English and Urdu.

![Two savings goals and how far along they are](docs/goals.png)

## The problem
Many women in South Asia save a little money quietly. They also save in groups called committees. Everyone pays the same amount each month, and each month one person gets all of it. This is often written in a notebook or a group chat, and it gets confusing.

HerLedger is that notebook, and it does the counting for you. **It only writes things down. It never holds or moves money.**

## What it does
- **Savings goals.** It tells you how much to save each week to get there in time.
- **Committees.** It shows whose turn it is, who has paid and who has not.
- **A ready message** to remind the group who still has to pay.
- **Privacy on a shared phone.** Hide all amounts, or press "Leave quickly" to log out and open a weather page.
- **Your data is yours.** Download everything, or delete it all.

| A committee | In Urdu on a phone |
|---|---|
| ![A circle of eight turns, and who has paid](docs/committee.png) | ![The savings page in Urdu](docs/goals-urdu-phone.png) |

## Try it
You need [Node.js](https://nodejs.org) 24 or newer. Open a terminal in this folder and paste these lines one by one.

```
npm install
npm run build
npm run seed
npm start
```

Then open http://127.0.0.1:4310. The third line makes a demo account and shows you its login.

## Is it finished?
It works on one computer. Before real people use it, these things are left:
- A native speaker should check the Urdu, because AI helped to write it.
- No real users have tried it yet.
- It is not online, and there is no "forgot password".
- The saved data is not locked with a code, so whoever runs the program can read it.

More for developers is in [docs/DETAILS.md](docs/DETAILS.md).

Built in December 2026 with Claude Code.
