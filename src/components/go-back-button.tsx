import styled from 'styled-components'

/**
 * 返回按钮：圆环 + 箭头，悬停时圆环变绿、箭头滑出替换（设计稿的 styled-components 版本）。
 * 设计稿为 76px，这里按 40/76 等比缩小到 40px（与页面标题图标同高），圆环、箭头与滑动距离同比换算。
 * 设计稿注释要求圆环颜色随明暗主题变化：浅色主题保持原样（黑色），深色主题（html.dark）改为浅灰。
 */
export function GoBackButton({
  onClick,
  label = '返回',
}: {
  onClick: () => void
  /** 按钮没有文字，用于 aria-label 与悬停提示 */
  label?: string
}) {
  return (
    <StyledWrapper>
      <div className='styled-wrapper'>
        <button
          className='button'
          type='button'
          onClick={onClick}
          aria-label={label}
          title={label}
        >
          <div className='button-box'>
            <span className='button-elem'>
              <svg
                viewBox='0 0 24 24'
                xmlns='http://www.w3.org/2000/svg'
                className='arrow-icon'
                aria-hidden
              >
                <path
                  fill='black'
                  d='M20 11H7.83l5.59-5.59L12 4l-8 8 8 8 1.41-1.41L7.83 13H20v-2z'
                />
              </svg>
            </span>
            <span className='button-elem'>
              <svg
                fill='black'
                viewBox='0 0  24 24'
                xmlns='http://www.w3.org/2000/svg'
                className='arrow-icon'
                aria-hidden
              >
                <path d='M20 11H7.83l5.59-5.59L12 4l-8 8 8 8 1.41-1.41L7.83 13H20v-2z' />
              </svg>
            </span>
          </div>
        </button>
      </div>
    </StyledWrapper>
  )
}

const StyledWrapper = styled.div`
  .styled-wrapper .button {
    display: block;
    position: relative;
    width: 40px;
    height: 40px;
    margin: 0;
    overflow: hidden;
    outline: none;
    background-color: transparent;
    cursor: pointer;
    border: 0;
  }

  .styled-wrapper .button:before {
    content: '';
    position: absolute;
    border-radius: 50%;
    inset: 4px;
    border: 2px solid black; /* Update dynamically for light/dark mode */
    transition:
      opacity 0.4s cubic-bezier(0.77, 0, 0.175, 1) 80ms,
      transform 0.5s cubic-bezier(0.455, 0.03, 0.515, 0.955) 80ms;
  }

  .styled-wrapper .button:after {
    content: '';
    position: absolute;
    border-radius: 50%;
    inset: 4px;
    border: 2.5px solid #599a53;
    transform: scale(1.3);
    transition:
      opacity 0.4s cubic-bezier(0.165, 0.84, 0.44, 1),
      transform 0.5s cubic-bezier(0.25, 0.46, 0.45, 0.94);
    opacity: 0;
  }

  .styled-wrapper .button:hover:before,
  .styled-wrapper .button:focus:before {
    opacity: 0;
    transform: scale(0.7);
    transition:
      opacity 0.4s cubic-bezier(0.165, 0.84, 0.44, 1),
      transform 0.5s cubic-bezier(0.25, 0.46, 0.45, 0.94);
  }

  .styled-wrapper .button:hover:after,
  .styled-wrapper .button:focus:after {
    opacity: 1;
    transform: scale(1);
    transition:
      opacity 0.4s cubic-bezier(0.77, 0, 0.175, 1) 80ms,
      transform 0.5s cubic-bezier(0.455, 0.03, 0.515, 0.955) 80ms;
  }

  .styled-wrapper .button-box {
    display: flex;
    position: absolute;
    top: 0;
    left: 0;
  }

  .styled-wrapper .button-elem {
    display: block;
    width: 16px;
    height: 16px;
    margin: 12px 10px 0 12px;
    transform: rotate(360deg);
    fill: #f0eeef;
  }

  .styled-wrapper .button:hover .button-box,
  .styled-wrapper .button:focus .button-box {
    transition: 0.4s;
    transform: translateX(-38px);
  }

  /* 深色主题：黑色圆环与箭头看不见，改为浅灰 */
  .dark & .styled-wrapper .button:before {
    border-color: #f0eeef;
  }
  .dark & .styled-wrapper .button-elem path {
    fill: #f0eeef;
  }
`
