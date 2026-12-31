---
title: Questions and removals
sidebarTitle: FAQ and removals
description: Short answers, and how to take something down.
---

## Is Flick free?

Yes. Browsing needs no account. Signing in and keys are free.

## Who made the references?

[Open UI](https://openui.lol/) and its creator, [21ar](https://github.com/21ar/open-ui),
recorded them and wrote the notes. Full credit to them for every reference here. Flick is a separate
project and isn't run by Open UI.

## Can I use these in my app?

Learn from them. The screens, logos and artwork belong to the companies that made them,
and Flick can't give you rights to them.

## Why is a label wrong?

A script adds the flow, screen, element and interaction labels. Trust the video.

## Does it work on design.aarav.wtf?

Yes. Use `api.design.aarav.wtf` and `mcp.design.aarav.wtf` in place of the `koryei.tech`
addresses.

## What does Flick know about me?

Browsing needs no account, and the website has no ads or analytics. If you sign in, Flick
stores your public GitHub profile, the apps you connected, a fingerprint of each key and
app login (never the real thing) and how many requests you make each day. It also keeps your
last 200 requests, including search words, so you can see what they were used for on your
account page, and you can clear them there. Keys, tokens and IP addresses are never stored in
that history.

## Ask for a removal

Do you own something on Flick and want it gone?

1. Open a pull request on [github.com/koryei/Flick](https://github.com/koryei/Flick).
2. Add one line to [`REMOVALS.txt`](https://github.com/koryei/Flick/blob/main/REMOVALS.txt):
   - an app slug, such as `example-app`, to remove the whole app
   - a 10-digit reference code, such as `1234567890`, to remove one reference

The reference code is shown under each reference. Once the pull request is merged and the
site is updated, Flick and its API stop showing what you listed.
