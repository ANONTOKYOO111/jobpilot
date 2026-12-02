"use client";

import { useState } from "react";

type HealthResponse = {
  status: string;
};

export default function Home() {
  const [status, setStatus] = useState("尚未检测");
  const [loading, setLoading] = useState(false);

  async function checkApi() {
    setLoading(true);

    try {
      const apiBaseUrl =
        process.env.NEXT_PUBLIC_API_BASE_URL ?? "http://localhost:8000";

      const response = await fetch(`${apiBaseUrl}/health`);

      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`);
      }

      const data: HealthResponse = await response.json();
      setStatus(data.status === "ok" ? "后端连接正常" : "后端状态异常");
    } catch {
      setStatus("无法连接后端");
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-gray-50">
      <section className="w-full max-w-md rounded-lg border bg-white p-8">
        <h1 className="text-2xl font-semibold text-gray-900">JobPilot</h1>
        <p className="mt-2 text-gray-600">API 状态：{status}</p>

        <button
          type="button"
          onClick={checkApi}
          disabled={loading}
          className="mt-6 rounded-md bg-black px-4 py-2 text-white disabled:opacity-50"
        >
          {loading ? "检测中..." : "检测后端连接"}
        </button>
      </section>
    </main>
  );
}