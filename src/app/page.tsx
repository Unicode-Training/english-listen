import ListenApp from "@/components/ListenApp";

export default function Home() {
  return (
    <main className="mx-auto w-full max-w-2xl flex-1 space-y-4 p-4 sm:p-8">
      <header>
        <h1 className="text-2xl font-bold">English Listen</h1>
        <p className="text-sm text-zinc-500">
          Nghe lần lượt các file audio trong thư mục Google Drive, có nghỉ giữa các bài.
        </p>
      </header>
      <ListenApp />
    </main>
  );
}
