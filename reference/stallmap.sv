// StallMap • single-clock timing replica, identity payload.
// Integrate sm_fifo between your own kernels. sm_stage models timing only.
module sm_fifo #(parameter W=32, D=4)(
 input wire clk,rst, input wire [W-1:0] din, input wire iv, output wire ir,
 output wire [W-1:0] dout, output wire ov, input wire ory);
 localparam P=D<=1?1:$clog2(D);
 reg [P-1:0] rd,wr;
 reg [$clog2(D+1)-1:0] used;
 reg [W-1:0] mem [0:D-1];
 assign ov=!rst && used!=0;
 assign ir=!rst && (used<D || (ov && ory));
 generate if(D==1) begin
   reg [W-1:0] one;
   always @(posedge clk) if(iv && ir) one<=din;
   assign dout=one;
 end else begin
   assign dout=mem[rd<D ? rd : 0];
   always @(posedge clk) if(iv && ir) mem[wr]<=din;
 end endgenerate
 wire push=iv && ir, pop=ov && ory;
 always @(posedge clk) begin
   if(rst) begin rd<=0; wr<=0; used<=0; end
   else begin
     if(push) begin wr<=wr==D-1?0:wr+1'b1; end
     if(pop) rd<=rd==D-1?0:rd+1'b1;
     case({push,pop})
       2'b10: used<=used+1'b1;
       2'b01: used<=used-1'b1;
       default: used<=used;
     endcase
   end
 end
endmodule

module sm_stage #(parameter W=32,L=1,II=1)(
 input wire clk,rst, input wire [W-1:0] din, input wire iv, output wire ir,
 output wire [W-1:0] dout, output wire ov, input wire ory, input wire en);
 reg [L-1:0] v;
 reg [L*W-1:0] data;
 reg [(II<=1?1:$clog2(II))-1:0] wait_count;
 wire advance=!v[L-1] || ory;
 assign ir=!rst && advance && en && wait_count==0;
 assign ov=!rst && v[L-1];
 assign dout=data[L*W-1 -: W];
 always @(posedge clk) begin
   if(rst) begin v<=0; wait_count<=0; end
   else begin
     if(advance) begin
       v<=(v<<1) | (iv && ir);
       data<=(data<<W) | din;
     end
     if(iv && ir) wait_count<=II-1;
     else if(wait_count!=0) wait_count<=wait_count-1'b1;
   end
 end
endmodule

module stallmap(input wire clk,rst, input wire [3:0] en,
 input wire [31:0] din, input wire iv, output wire ir,
 output wire [31:0] dout, output wire ov, input wire ory);
 wire [31:0] d0; wire v0,r0;
 wire [31:0] d1; wire v1,r1;
 wire [31:0] d2; wire v2,r2;
 wire [31:0] d3; wire v3,r3;
 wire [31:0] d4; wire v4,r4;
 wire [31:0] d5; wire v5,r5;
 wire [31:0] d6; wire v6,r6;
 wire [31:0] d7; wire v7,r7;
 assign d0=din; assign v0=iv; assign ir=r0;
 assign dout=d7; assign ov=v7; assign r7=ory;
 sm_stage #(32,2,1) s0(clk,rst,d0,v0,r0,d1,v1,r1,en[0]);
 sm_fifo #(32,1) q0(clk,rst,d1,v1,r1,d2,v2,r2);
 sm_stage #(32,1,1) s1(clk,rst,d2,v2,r2,d3,v3,r3,en[1]);
 sm_fifo #(32,4) q1(clk,rst,d3,v3,r3,d4,v4,r4);
 sm_stage #(32,3,1) s2(clk,rst,d4,v4,r4,d5,v5,r5,en[2]);
 sm_fifo #(32,12) q2(clk,rst,d5,v5,r5,d6,v6,r6);
 sm_stage #(32,1,1) s3(clk,rst,d6,v6,r6,d7,v7,r7,en[3]);
endmodule
