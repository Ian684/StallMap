set script_dir [file normalize [file dirname [info script]]]
set repo_dir [file normalize [file join $script_dir .. ..]]
set build_dir [file normalize [file join $repo_dir build pynqz2]]
file mkdir $build_dir

create_project -force stallmap_pynqz2 $build_dir/vivado -part xc7z020clg400-1
set_property board_part tul.com.tw:pynq-z2:part0:1.0 [current_project]
add_files [file join $repo_dir reference stallmap.sv]
add_files [file join $repo_dir board pynqzu stallmap_axi_lite.v]
set_property file_type SystemVerilog [get_files *stallmap.sv]
set_property source_mgmt_mode None [current_project]
set_property top stallmap_axi_lite [current_fileset]

ipx::package_project -root_dir $build_dir/ip -vendor user.org -library user -taxonomy /UserIP -import_files -set_current false
set ip_repos [get_property ip_repo_paths [current_project]]
lappend ip_repos $build_dir/ip
set_property ip_repo_paths $ip_repos [current_project]
update_ip_catalog

create_bd_design "stallmap_z2_bd"
set ps [create_bd_cell -type ip -vlnv xilinx.com:ip:processing_system7:5.5 processing_system7]
apply_bd_automation -rule xilinx.com:bd_rule:processing_system7 -config {make_external "FIXED_IO, DDR" apply_board_preset "1" } $ps
set inter [create_bd_cell -type ip -vlnv xilinx.com:ip:axi_interconnect:2.1 axi_interconnect]
set reset [create_bd_cell -type ip -vlnv xilinx.com:ip:proc_sys_reset:5.0 proc_sys_reset]
set ip [create_bd_cell -type ip -vlnv user.org:user:stallmap_axi_lite:1.0 stallmap_axi_lite]

set_property -dict [list CONFIG.NUM_MI {1}] $inter
connect_bd_intf_net [get_bd_intf_pins $ps/M_AXI_GP0] [get_bd_intf_pins $inter/S00_AXI]
connect_bd_intf_net [get_bd_intf_pins $inter/M00_AXI] [get_bd_intf_pins $ip/s_axi]

connect_bd_net [get_bd_pins $ps/FCLK_CLK0] [get_bd_pins $ps/M_AXI_GP0_ACLK]
connect_bd_net [get_bd_pins $ps/FCLK_CLK0] [get_bd_pins $inter/ACLK]
connect_bd_net [get_bd_pins $ps/FCLK_CLK0] [get_bd_pins $inter/S00_ACLK]
connect_bd_net [get_bd_pins $ps/FCLK_CLK0] [get_bd_pins $inter/M00_ACLK]
connect_bd_net [get_bd_pins $ps/FCLK_CLK0] [get_bd_pins $ip/s_axi_aclk]
connect_bd_net [get_bd_pins $ps/FCLK_CLK0] [get_bd_pins $reset/slowest_sync_clk]
connect_bd_net [get_bd_pins $ps/FCLK_RESET0_N] [get_bd_pins $reset/ext_reset_in]
connect_bd_net [get_bd_pins $reset/peripheral_aresetn] [get_bd_pins $inter/ARESETN]
connect_bd_net [get_bd_pins $reset/peripheral_aresetn] [get_bd_pins $inter/S00_ARESETN]
connect_bd_net [get_bd_pins $reset/peripheral_aresetn] [get_bd_pins $inter/M00_ARESETN]
connect_bd_net [get_bd_pins $reset/peripheral_aresetn] [get_bd_pins $ip/s_axi_aresetn]

assign_bd_address
validate_bd_design
save_bd_design

make_wrapper -files [get_files $build_dir/vivado/stallmap_pynqz2.srcs/sources_1/bd/stallmap_z2_bd/stallmap_z2_bd.bd] -top
add_files -norecurse $build_dir/vivado/stallmap_pynqz2.gen/sources_1/bd/stallmap_z2_bd/hdl/stallmap_z2_bd_wrapper.v
set_property top stallmap_z2_bd_wrapper [current_fileset]
update_compile_order -fileset sources_1

launch_runs impl_1 -to_step write_bitstream -jobs 4
wait_on_run impl_1

open_run impl_1
set impl_dir [get_property DIRECTORY [get_runs impl_1]]
file copy -force [file join $impl_dir stallmap_z2_bd_wrapper.bit] $build_dir/stallmap_z2.bit
set hwh_candidates [list \
  [file join $build_dir vivado stallmap_pynqz2.gen sources_1 bd stallmap_z2_bd hw_handoff stallmap_z2_bd.hwh] \
  [file join $build_dir vivado stallmap_pynqz2.gen sources_1 bd stallmap_z2_bd synth stallmap_z2_bd.hwh] \
  [file join $impl_dir stallmap_z2_bd_wrapper.hwh]]
foreach hwh $hwh_candidates {
  if {[file exists $hwh]} {
    file copy -force $hwh $build_dir/stallmap_z2.hwh
    break
  }
}
