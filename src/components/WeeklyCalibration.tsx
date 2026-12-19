import { useEffect, useState } from "react";
import { SlidersHorizontal } from "lucide-react";
import { getJson, request } from "../lib/api";

type Calibration = { title: string; previous: number; minutes: number; days: number };

export default function WeeklyCalibration({
  refreshKey,
  embedded = false,
}: {
  refreshKey?: number;
  embedded?: boolean;
}) {
  const [cards, setCards] = useState<Calibration[]>([]);
  const [notice, setNotice] = useState("");
  const [loadFailed, setLoadFailed] = useState(false);
  useEffect(() => {
    let active = true;
    setLoadFailed(false);
    void getJson<Calibration[]>("/api/strategy/calibrations")
      .then((v) => {
        if (active) setCards(v);
      })
      .catch(() => {
        if (active) setLoadFailed(true);
      });
    return () => {
      active = false;
    };
  }, [refreshKey]);

  if (!cards.length && !notice && !loadFailed) return null;

  const content = (
    <>
      <div className="calib-head">
        <span className="calib-title">
          <SlidersHorizontal size={12} strokeWidth={2} />
          估时校准
        </span>
        <span className="report-scope-pill">近7天</span>
      </div>
      {loadFailed && (
        <p className="calib-notice bad" role="status">
          加载失败，请重试
        </p>
      )}
      {cards.length > 0 && (
        <div className="calib-list">
          {cards.map((card) => (
            <div key={card.title} className="calib-row">
              <span className="calib-text">
                「{card.title}」{card.previous}m → {card.minutes}m（{card.days}日）
              </span>
              <button
                type="button"
                className="model-btn primary calib-btn"
                onClick={async () => {
                  try {
                    await request(
                      "POST",
                      `/api/strategy/calibrations?${new URLSearchParams({
                        title: card.title,
                        minutes: String(card.minutes),
                      })}`,
                    );
                    setCards((prev) => prev.filter((v) => v.title !== card.title));
                    setNotice(`已设为 ${card.minutes}m`);
                  } catch {
                    setNotice("保存失败");
                  }
                }}
              >
                设为 {card.minutes}m
              </button>
            </div>
          ))}
        </div>
      )}
      {notice && (
        <p className="calib-notice" role="status">
          {notice}
        </p>
      )}
    </>
  );

  if (embedded) return <div className="calib-embedded">{content}</div>;
  return <section className="report-card">{content}</section>;
}
