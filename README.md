<div align="center">
  <br />
  <h1 align="center">Download Commander 🚀</h1>
  <p align="center">
    An intelligent web app for generating precise <code>yt-dlp</code> and <code>ffmpeg</code> commands.
  </p>
  <br />
</div>
<p align="center">
  <img src="user-interface.png" alt="Download Commander Screenshot" width="700">
</p>

## 📋 Table of Contents

* [Why Download Commander?](#why-download-commander)
* [Key Features](#-key-features)
* [Workflow](#️-workflow)
* [Local Setup](#️-local-setup)
* [Contributing](#-contributing)
* [License](#license)

## 🤔 Why Download Commander?

`yt-dlp` is an incredibly powerful tool for downloading media, but mastering its vast number of command-line options can be complex and time-consuming. **Download Commander** demystifies this process with a user-friendly web interface.

This app empowers you to visually configure download settings and instantly generates the precise `yt-dlp` command you need. It also features an **AI Metadata Assistant**, powered by the Gemini API, to automatically fetch and tag your media files, and it even generates the `ffmpeg` command to apply them.

Built with React and Vite, Download Commander is a modern tool designed to streamline your entire media downloading workflow.

## ✨ Key Features

* **Intuitive Command Generation:** Visually select options for audio extraction, metadata, thumbnails, and more to build the perfect `yt-dlp` command.
* **AI Metadata Assistant:**
  * Automatically fetches rich metadata (title, artist, album, genre, etc.) for any given media URL using the Gemini API.
  * Generates the `ffmpeg` command to embed the fetched metadata directly into your downloaded files.
* **Advanced Troubleshooting Solvers:**
  * Easily solve common "Sign in to confirm you’re not a bot" errors by using cookies from your logged-in browser.
  * Fix JavaScript and signature-related errors with one-click toggles for `QuickJS` and remote component solvers.
* **Cross-Platform Support:** Generate commands tailored for **macOS**, **Windows (CMD, PowerShell, WSL)**, and **Linux**.
* **Flexible Output Configuration:**
  * Customize output paths and filenames using powerful templates.
  * Use presets for common naming schemes (e.g., `Uploader/Title.ext`).
* **Comprehensive Settings:** Fine-tune every aspect, including binary paths for `yt-dlp` and `ffmpeg`, and authentication methods.

## 🗺️ Roadmap

Here are some of the planned features and improvements for future versions of Download Commander:

*   **Cross-Platform Desktop App with Tauri:**
    *   Package the existing web application into a native desktop app for macOS, Windows, and Linux using Tauri.
    *   This will provide a more integrated, offline-first experience, removing the need to run the app in a local development server.
    *   Benefits include a smaller bundle size, improved performance, and enhanced security.

*   **Automated Post-Download Actions:**
    *   **"Add to Apple Music" Automation (macOS):**
        *   Implement a feature to automatically move the downloaded and tagged audio file to the user's `"Automatically Add to Music"` folder on macOS. This will completely streamline the process of adding new songs to the Apple Music library.
    *   **Custom Folder Actions:**
        *   Allow users to specify a custom folder where downloaded files should be moved after processing.

*   **Enhanced User Experience:**
    *   **Download Queue & History:** Implement a system to queue multiple URLs for command generation and keep a history of past downloads.
    *   **In-App Command Execution:** Explore the possibility of running `yt-dlp` and `ffmpeg` commands directly from the app interface, providing real-time progress and output.

*   **Expanded AI Capabilities:**
    *   **Batch Metadata Fetching:** Add the ability to analyze and fetch metadata for multiple URLs at once.

## ⚙️ Workflow

1. **Paste URL:** Paste your media link (e.g., a YouTube video) into the main input field.
2. **Configure Download:**
    * Toggle **Audio Extraction** to get a high-quality MP3.
    * Enable **Add Metadata** and **Embed Thumbnail** to include tags and cover art.
    * The `yt-dlp` command is generated for you in real-time.
3. **(Optional) Fetch AI Metadata:**
    * Navigate to the **AI Metadata** tab.
    * Click **Analyze URL** to fetch tags using your Gemini API key. You can get a key from Google AI Studio.
    * The `ffmpeg` command to apply these tags will be generated.
4. **Copy & Execute:**
    * Copy the generated `yt-dlp` command and run it in your terminal to download the file.
    * After downloading, copy and run the generated `ffmpeg` command to tag the file.

## 🛠️ Local Setup

**Prerequisites:**

* Node.js
* yt-dlp
* Deno (Required for some YouTube downloads)
* FFmpeg (Required for audio extraction and metadata embedding)

### A Note on YouTube Downloads

YouTube has implemented security measures that require a JavaScript runtime to download high-quality media. `yt-dlp` uses Deno to solve these "JavaScript challenges." Without Deno, you may encounter errors or find that certain audio and video formats are missing.

### Install Dependencies

It is recommended to install `yt-dlp`, `ffmpeg`, and `deno` to ensure full functionality.

#### macOS

```bash
brew install yt-dlp
brew install ffmpeg
brew install deno
```

#### Windows

```bash
winget install yt-dlp
winget install ffmpeg
winget install --id=DenoLand.Deno
```

#### Linux

```bash
sudo curl -L https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp -o /usr/local/bin/yt-dlp
sudo chmod a+rx /usr/local/bin/yt-dlp
sudo apt-get install ffmpeg
curl -fsSL <https://deno.land/install.sh> | sh
```

### Install and Run the App

1. **Install dependencies:**

    ```bash
    npm install
    ```

2. **Set up environment variables:**
    Create a `.env.local` file by copying the example:

    ```bash
    cp .env.example .env.local
    ```

    Next, open the `.env.local` file and set your `GEMINI_API_KEY`. You can also pre-configure default paths for your operating system to streamline your workflow.

3. **Run the app:**

    ```bash
    npm run dev
    ```

## 🤝 Contributing
Contributions are what make the open-source community such an amazing place to learn, inspire, and create. Any contributions you make are **greatly appreciated**.

If you have a suggestion that would make this better, please fork the repo and create a pull request. You can also simply open an issue with the tag "enhancement".

1.  Fork the Project
2.  Create your Feature Branch (`git checkout -b feature/AmazingFeature`)
3.  Commit your Changes (`git commit -m 'Add some AmazingFeature'`)
4.  Push to the Branch (`git push origin feature/AmazingFeature`)
5.  Open a Pull Request

Don't forget to give the project a star! Thanks again!

## 📜 License

This project is licensed under the MIT License. See the `LICENSE` file for more information.

Copyright (c) 2026

Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the "Software"), to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.
