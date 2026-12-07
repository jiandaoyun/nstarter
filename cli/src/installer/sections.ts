// 部署渲染和追加报告共用相同的模块区段语法
export const moduleStart = /^\s*\/{2}#module\s+([\w|]+)$/;
export const moduleEnd = /^\s*\/{2}#endmodule\s+([\w|]+)$/;
export const altStart = /^\s*\/{2}#alt/;
export const altEnd = /^\s*\/{2}#endalt/;
