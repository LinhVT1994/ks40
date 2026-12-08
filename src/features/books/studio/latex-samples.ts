/** Ready-made LaTeX for the studio's LaTeX menu: formulas KaTeX sets, and drawings in Lenote's TikZ styles. */
export const LATEX_SAMPLES: { label: string; hint: string; tex: string }[] = [
  { label: 'Công thức', hint: 'Một dòng toán, chữ thật', tex: String.raw`E = mc^2` },
  { label: 'Phân số và tổng', hint: '\\frac, \\sum', tex: String.raw`\sum_{k=1}^{n} k = \frac{n(n+1)}{2}` },
  { label: 'Hệ phương trình', hint: 'Nhiều dòng thẳng hàng', tex: String.raw`\begin{aligned} 2x + y &= 7 \\ x - y &= -1 \end{aligned}` },
  { label: 'Ma trận', hint: 'pmatrix', tex: String.raw`A = \begin{pmatrix} 1 & 2 \\ 3 & 4 \end{pmatrix}` },
  {
    label: 'Sơ đồ quy trình', hint: 'TikZ: các bước nối nhau', tex: String.raw`\begin{tikzpicture}[node distance=7mm]
  \node[buoc] (a) {Ý tưởng};
  \node[buoc, right=of a] (b) {Bản nháp};
  \node[buoc, right=of b] (c) {Góp ý};
  \node[ketqua, right=of c] (d) {Xuất bản};
  \draw[noi] (a) -- (b);
  \draw[noi] (b) -- (c);
  \draw[noi] (c) -- (d);
  \draw[noi] (c.south) -- ++(0,-6mm) -| node[nhan, pos=0.25] {sửa lại} (b.south);
\end{tikzpicture}`,
  },
  {
    label: 'Cây quyết định', hint: 'TikZ: câu hỏi Có / Không', tex: String.raw`\begin{tikzpicture}
  \node[cauhoi] (r) at (0,0) {Cùng một ý?};
  \node[cauhoi] (x) at (-3,-2.2) {Một cặp\\liền nhau?};
  \node[cauhoi] (y) at (3,-2.2) {Cùng\\khu vực?};
  \node[ketqua] (x1) at (-4.4,-4.5) {\textbf{8px}\\space-2};
  \node[buoc] (x2) at (-1.5,-4.5) {\textbf{16px}\\space-4};
  \node[ghichu] (y1) at (1.5,-4.5) {\textbf{24px}\\space-6};
  \node[canhbao] (y2) at (4.4,-4.5) {\textbf{48px}\\space-12};
  \foreach \p/\c/\l in {r/x/Có, r/y/Không, x/x1/Có, x/x2/Không, y/y1/Có, y/y2/Không}
    \draw[noi] (\p.south) -- ++(0,-0.35) -| node[nhan, pos=0.25] {\l} (\c.north);
\end{tikzpicture}`,
  },
  {
    label: 'Đồ thị hàm số', hint: 'TikZ: trục và đường cong', tex: String.raw`\begin{tikzpicture}[scale=0.9]
  \draw[->] (-3,0) -- (3.2,0) node[right] {$x$};
  \draw[->] (0,-1) -- (0,4.4) node[above] {$y$};
  \draw[lnblue, line width=1.4pt, domain=-2:2, samples=60] plot (\x, {\x*\x}) node[right] {$y = x^2$};
  \draw[lnred, line width=1.4pt, domain=-2.5:2.5] plot (\x, {0.5*\x + 1}) node[right] {$y = \tfrac{x}{2} + 1$};
\end{tikzpicture}`,
  },
  {
    label: 'Bảng', hint: 'tabular với đường kẻ đẹp', tex: String.raw`\begin{tabular}{lrl}
\toprule
\textbf{Tên} & \textbf{Giá trị} & \textbf{Dùng cho} \\
\midrule
space-2 & 8px & hai thứ liền nhau \\
space-4 & 16px & trong một nhóm \\
space-6 & 24px & giữa các nhóm \\
\bottomrule
\end{tabular}`,
  },
];
