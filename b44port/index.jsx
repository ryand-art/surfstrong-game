import { createFileRoute } from "@tanstack/react-router";
import { useEffect } from "react";
import { base44 } from "@/api/base44Client";
import { GAME_HTML } from "@/game/markup";
import { startGame } from "@/game/engine";
import gameCss from "@/game/game.css?url";

const FONTS =
  "https://fonts.googleapis.com/css2?family=Permanent+Marker&family=Teko:wght@500;700&family=Outfit:wght@400;600&display=swap";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "SurfStrong with Jerson" },
      { name: "viewport", content: "width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no,viewport-fit=cover" },
      { name: "description", content: "Surf with Jerson! Jump sharks, grind rails and land wild trick combos in this retro neon surf game." },
      { name: "theme-color", content: "#0d0221" },
      { name: "apple-mobile-web-app-capable", content: "yes" },
      { name: "mobile-web-app-capable", content: "yes" },
      { name: "apple-mobile-web-app-status-bar-style", content: "black-translucent" },
      { name: "apple-mobile-web-app-title", content: "SurfStrong" },
    ],
    links: [
      { rel: "manifest", href: "/manifest.webmanifest" },
      { rel: "apple-touch-icon", href: "/icon-180.png" },
      { rel: "preconnect", href: "https://fonts.googleapis.com" },
      { rel: "stylesheet", href: FONTS },
      { rel: "stylesheet", href: gameCss },
    ],
  }),
  component: GamePage,
});

// The game talks to Base44 only through these two calls: the online leaderboard.
const leaderboard = {
  async submitScore({ name, score, level }) {
    return base44.entities.Score.create({ name, score, level });
  },
  async loadTop() {
    const page = await base44.entities.Score.filter({}, { sort: "-score", limit: 10 });
    return Array.isArray(page) ? page : page?.items || [];
  },
};

function GamePage() {
  useEffect(() => {
    startGame(leaderboard);
  }, []);
  return <div id="ssg-root" dangerouslySetInnerHTML={{ __html: GAME_HTML }} />;
}
