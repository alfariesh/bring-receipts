import { useEffect, useState } from "react";
import Backdrop from "./components/Backdrop.tsx";
import { usePath } from "./lib/router.ts";
import Landing from "./pages/Landing.tsx";
import Review from "./pages/Review.tsx";

export default function App() {
  const path = usePath();
  const reviewId = path.match(/^\/r\/([A-Za-z0-9_-]{6,32})\/?$/)?.[1];
  const [dim, setDim] = useState(false);

  useEffect(() => {
    if (!reviewId) setDim(false);
  }, [reviewId]);

  return (
    <>
      <Backdrop dim={dim} />
      {reviewId ? <Review key={reviewId} id={reviewId} onReading={setDim} /> : <Landing />}
    </>
  );
}
