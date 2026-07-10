# Download Commander

High-precision yt-dlp command generator for macOS.

## Overview

A web app that allows downloading files from various sources using yt-dlp. It generates precise command-line instructions based on user inputs, simplifying the download process. It is a modern React application built with Vite.

## Features

- User-friendly interface to input download parameters.
- Supports various media types and formats.
- Generates ready-to-use yt-dlp commands.

## Usage

1. Configure your download settings in the web interface.
2. Copy the generated command.
3. Paste and run it in your terminal.

## Run Locally

**Prerequisites:**  Node.js, yt-dlp

### Install yt-dlp

#### macOS

```bash
brew install yt-dlp
```

#### Windows

```bash
winget install yt-dlp
```

#### Linux

```bash
sudo curl -L https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp -o /usr/local/bin/yt-dlp
sudo chmod a+rx /usr/local/bin/yt-dlp
```

### Install and Run the App

1. Install dependencies:
   `npm install`
2. Set the `GEMINI_API_KEY` in [.env.local](.env.local) to your Gemini API key
3. Run the app:
   `npm run dev`
