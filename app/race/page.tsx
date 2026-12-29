import type { Metadata } from "next";
import RaceGameView from "./RaceGameView";

export const metadata: Metadata = {
  title: "카니의 테일즈런너 모험",
  description: "카니와 함께 8개의 챕터를 달리며 성장하고 코디하는 3D 레이싱 RPG",
};

export default function RacePage() {
  return <RaceGameView />;
}
