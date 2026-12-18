import { render } from "@testing-library/react";
import { ToastContainer } from "./Toast";

it("将提示固定在窗口顶部居中位置", () => {
  const { container } = render(<ToastContainer />);
  const classes = Array.from(container.firstElementChild!.classList);
  expect(classes).toEqual(expect.arrayContaining(["fixed", "top-4", "left-1/2", "-translate-x-1/2"]));
  expect(classes).not.toContain("right-4");
});
