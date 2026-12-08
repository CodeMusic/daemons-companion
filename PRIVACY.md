# DAEMONS companion -- privacy

*Last updated 8 December 2026. This covers the DAEMONS companion app for iPhone, iPad and Mac, its site and its
server.*

**DAEMONS companion collects nothing for its developer.** There are no accounts, no analytics, no advertising and no
tracking. What the app knows stays on your devices: on the device itself when it hosts your daemon alone, or on a
companion server you run on your own computer.

## What the app reads, and where it goes

| | what | where it goes |
|---|---|---|
| **Apple Health** | today's step count, read only, with your permission | your own companion server, or nowhere when the device hosts alone. Never used for advertising, never written. |
| **Microphone** | only while you talk to your daemon (TALK), dictate in CHAT, record a meeting, or play the flute in the SONGBOOK | Your words are turned into text on the device where it can, or on your own companion server. A device that cannot do it alone may use Apple's speech recognition, unless SETTINGS, THE MIND keeps TALK to AT HOME or THIS PHONE. The flute listens only for how loud you breathe; nothing is kept or sent. |
| **What you say to your daemons** | what you write in CHAT, what you say aloud on the phone, and the answers | your own companion server, until you delete the conversation, and a copy on your device. Which AI model answers is below. |
| **Your picture** | a picture you choose for CHAT, if you choose one | nowhere: a small copy stays on the device until you remove it. The app sees no other photo. |
| **Bluetooth** | a link to an optional handheld you own, and meeting other companions nearby | the handheld itself. A meeting beacon carries a kind of daemon and a random tag that changes every hour -- no name, no account, no location. |
| **Local network** | finding and reaching your companion server | your own computer, at home or over your own private network (Tailscale). |
| **Your game** | the FireRed or LeafGreen file you choose from Files | it is read on the device to make DAEMONS from it, and kept there. Nothing of it leaves the device. |
| **Your goals, routines and saves** | what you enter, and your game's save | the device, and your own companion server when paired. |

## Things the app downloads

To make and play DAEMONS, the app downloads the DAEMONS patch and its release list from GitHub, and the emulator from
EmulatorJS's public servers. These are ordinary downloads: they send nothing about you, though, like any website,
those servers see your device's internet address.

## Services you choose to connect

Your companion server can be connected, by you, to other services -- an AI model for your daemon's voice, Home
Assistant, the weather for a city you set. Those connections run from your own server, and what you send them is
governed by that service's own terms. None is connected by default.

**Your daemon's answers.** Your companion server answers what you write in CHAT only with AI models in your own home. What you say
aloud may go to a service you connected. The device may also answer with Apple's own on-device model, or with an AI model whose address
you gave it: that one is sent the message and the last few before it. SETTINGS, THE MIND can keep TALK and CHAT in the app at home; TALK on the lock
screen goes through your server, as it is set up.

**Away from home**, the app reaches your server over your own private network, or through a relay on your own n8n, which may keep a
record of what it carries. With TALK set to AT HOME or THIS PHONE in SETTINGS, THE MIND, what is written in CHAT never goes through the relay.

**Deleting.** CHAT's menu deletes a conversation from your server, and its text and the voice recordings made in CHAT from your devices: another device's go when it next hears from
your server. What the daemon already remembers stays, and so do
backups you made and the recording of an answer to something you said aloud with TALK. Your server, at home, may also keep the sound of
an answer it read aloud or a song it sang.

## Children

The app asks for no personal information and is suitable for all ages.

## Changes and questions

If this policy changes, the new version will be published here with a new date. Questions:
[open an issue](https://github.com/CodeMusic/daemons-companion/issues).
